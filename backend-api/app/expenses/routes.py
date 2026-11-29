from datetime import date
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import CurrentUser
from app.budgets.healing import schedule_healing_for_user
from app.category.schemas import CategoryResponse
from app.category.service import list_categories
from app.db.database import get_db
from app.expenses.schemas import (
	DeleteResponse,
	ExpenseCreate,
	ExpenseFeedItem,
	ExpenseResponse,
	ExpenseUpdate,
)
from app.expenses.service import (
	CategoryNotFoundError,
	PlaidExpenseFieldsError,
	create_expense,
	delete_expense_item,
	list_expense_feed,
	update_expense_item,
)
router = APIRouter(prefix="/expenses", tags=["expenses"])

@router.get("/categories", response_model=list[CategoryResponse])
async def get_expense_categories(
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CategoryResponse]:
	categories = await list_categories(db, current_user.userid)
	return [CategoryResponse.model_validate(category) for category in categories]



@router.post("", response_model=ExpenseResponse, status_code=status.HTTP_201_CREATED)
async def post_expense(
	expense_data: ExpenseCreate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	background_tasks: BackgroundTasks,
) -> ExpenseResponse:
	try:
		expense = await create_expense(db, current_user.userid, expense_data)
	except CategoryNotFoundError:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Category not found",
		)
	if expense.categoryid is not None and expense.amount != 0:
		schedule_healing_for_user(
			background_tasks,
			db,
			current_user.userid,
			trigger_source="manual_expense",
			idempotency_key=f"manual_create:{expense.expenseid}",
		)
	return ExpenseResponse.model_validate(expense)


@router.get("", response_model=list[ExpenseFeedItem])
async def get_expenses(
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	start_date: date | None = None,
	end_date: date | None = None,
	categoryid: Annotated[int | None, Query(gt=0)] = None,
	merchant: Annotated[str | None, Query(min_length=1, max_length=255)] = None,
	limit: Annotated[int, Query(ge=1, le=500)] = 100,
	offset: Annotated[int, Query(ge=0)] = 0,
) -> list[ExpenseFeedItem]:
	if start_date is not None and end_date is not None and start_date > end_date:
		raise HTTPException(
			status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
			detail="start_date must be on or before end_date",
		)
	if merchant is not None and not merchant.strip():
		raise HTTPException(
			status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
			detail="merchant must contain non-whitespace characters",
		)

	feed_items = await list_expense_feed(
		db,
		current_user.userid,
		start_date=start_date,
		end_date=end_date,
		categoryid=categoryid,
		merchant=merchant,
		limit=limit,
		offset=offset,
	)
	return [ExpenseFeedItem.model_validate(item) for item in feed_items]


@router.put("/{source}/{item_id}", response_model=ExpenseFeedItem)
async def update_expense(
	source: str,
	item_id: int,
	expense_data: ExpenseUpdate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	background_tasks: BackgroundTasks,
) -> ExpenseFeedItem:
	if source not in ("manual", "plaid"):
		raise HTTPException(
			status_code=status.HTTP_400_BAD_REQUEST,
			detail="Source must be 'manual' or 'plaid'",
		)

	try:
		updated = await update_expense_item(
			db, current_user.userid, source, item_id, expense_data
		)
	except CategoryNotFoundError:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Category not found",
		)
	except PlaidExpenseFieldsError:
		raise HTTPException(
			status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
			detail="Plaid transaction amounts and dates cannot be edited",
		)
	if not updated:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Expense item not found",
		)
	schedule_healing_for_user(background_tasks, db, current_user.userid)
	return ExpenseFeedItem.model_validate(updated)


@router.delete("/{source}/{item_id}", status_code=status.HTTP_200_OK)
async def delete_expense(
	source: str,
	item_id: int,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	background_tasks: BackgroundTasks,
) -> None:
	if source not in ("manual", "plaid"):
		raise HTTPException(
			status_code=status.HTTP_400_BAD_REQUEST,
			detail="Source must be 'manual' or 'plaid'",
		)

	success = await delete_expense_item(db, current_user.userid, source, item_id)
	if not success:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Expense item not found",
		)
	schedule_healing_for_user(background_tasks, db, current_user.userid)
	return DeleteResponse(message="Expense item deleted successfully")
