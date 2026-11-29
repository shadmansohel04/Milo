from datetime import date
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import CurrentUser
from app.auth.models import User
from app.budgets.healing import schedule_healing_for_user
from app.budgets.schemas import (
	BudgetCreate,
	BudgetResponse,
	BudgetRulesUpdate,
	BudgetSummaryResponse,
	BudgetUpdate,
	BudgetUpsert,
	OverallBudgetResponse,
	OverallBudgetUpdate,
)
from app.budgets.service import (
	BudgetExistsError,
	BudgetHierarchyError,
	CategoryNotFoundError,
	create_budget,
	delete_budget,
	get_budget,
	get_user_overall_budget,
	list_budgets,
	set_user_overall_budget,
	update_budget,
	update_budget_rules,
	upsert_budget,
)
from app.db.database import get_db
from app.expenses.schemas import DeleteResponse

router = APIRouter(prefix="/budgets", tags=["budgets"])


@router.get("", response_model=BudgetSummaryResponse)
async def get_budgets(
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	month: Annotated[
		date | None,
		Query(description="Any date in the month to report on. Defaults to this month."),
	] = None,
	x_timezone: Annotated[str | None, Header(alias="X-Timezone")] = None,
) -> BudgetSummaryResponse:
	user_tz = x_timezone
	if user_tz is None and isinstance(db, AsyncSession):
		raw_tz = await db.scalar(select(User.timezone).where(User.userid == current_user.userid))
		if isinstance(raw_tz, str):
			user_tz = raw_tz
	summary = await list_budgets(db, current_user.userid, month, user_timezone=user_tz)
	return BudgetSummaryResponse.model_validate(summary)


@router.get("/overall", response_model=OverallBudgetResponse)
async def get_overall_budget(
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> OverallBudgetResponse:
	budget = await get_user_overall_budget(db, current_user.userid)
	return OverallBudgetResponse(
		monthly_budget=float(budget) if budget is not None else None
	)


@router.put("/overall", response_model=OverallBudgetResponse)
async def set_overall_budget(
	payload: OverallBudgetUpdate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	background_tasks: BackgroundTasks,
) -> OverallBudgetResponse:
	updated = await set_user_overall_budget(db, current_user.userid, payload.amount)
	schedule_healing_for_user(
		background_tasks, db, current_user.userid, trigger_source="budget_edit"
	)
	return OverallBudgetResponse(
		monthly_budget=float(updated) if updated is not None else None
	)


@router.get("/{budgetid}", response_model=BudgetResponse)
async def get_budget_by_id(
	budgetid: int,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	month: Annotated[
		date | None,
		Query(description="Any date in the month to report on. Defaults to this month."),
	] = None,
) -> BudgetResponse:
	budget = await get_budget(db, current_user.userid, budgetid, month)
	if not budget:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Budget not found",
		)
	return BudgetResponse.model_validate(budget)


@router.post("", response_model=BudgetResponse, status_code=status.HTTP_201_CREATED)
async def post_budget(
	budget_data: BudgetCreate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> BudgetResponse:
	try:
		budget = await create_budget(db, current_user.userid, budget_data)
	except CategoryNotFoundError:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Category not found",
		)
	except BudgetExistsError:
		raise HTTPException(
			status_code=status.HTTP_409_CONFLICT,
			detail="A budget already exists for this category",
		)
	except BudgetHierarchyError as exc:
		raise HTTPException(
			status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
			detail=str(exc),
		)
	return BudgetResponse.model_validate(budget)


@router.post("/upsert", response_model=BudgetResponse)
async def post_upsert_budget(
	budget_data: BudgetUpsert,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> BudgetResponse:
	try:
		budget = await upsert_budget(db, current_user.userid, budget_data)
	except CategoryNotFoundError:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Category not found",
		)
	except BudgetHierarchyError as exc:
		raise HTTPException(
			status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
			detail=str(exc),
		)
	return BudgetResponse.model_validate(budget)


@router.put("/{budgetid}", response_model=BudgetResponse)
async def put_budget(
	budgetid: int,
	budget_data: BudgetUpdate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	background_tasks: BackgroundTasks,
) -> BudgetResponse:
	try:
		updated = await update_budget(db, current_user.userid, budgetid, budget_data)
	except BudgetHierarchyError as exc:
		raise HTTPException(
			status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
			detail=str(exc),
		)
	if not updated:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Budget not found",
		)
	schedule_healing_for_user(
		background_tasks, db, current_user.userid, trigger_source="budget_edit"
	)
	return BudgetResponse.model_validate(updated)


@router.patch("/{budgetid}/rules", response_model=BudgetResponse)
async def patch_budget_rules(
	budgetid: int,
	rules_data: BudgetRulesUpdate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	background_tasks: BackgroundTasks,
) -> BudgetResponse:
	updated = await update_budget_rules(db, current_user.userid, budgetid, rules_data)
	if not updated:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Budget not found",
		)
	schedule_healing_for_user(
		background_tasks, db, current_user.userid, trigger_source="budget_edit"
	)
	return BudgetResponse.model_validate(updated)


@router.delete("/{budgetid}", response_model=DeleteResponse)
async def remove_budget(
	budgetid: int,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	background_tasks: BackgroundTasks,
) -> DeleteResponse:
	success = await delete_budget(db, current_user.userid, budgetid)
	if not success:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Budget not found",
		)
	schedule_healing_for_user(
		background_tasks, db, current_user.userid, trigger_source="budget_edit"
	)
	return DeleteResponse(message="Budget deleted successfully")