from datetime import date
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import CurrentUser
from app.budgets.healing.schemas import (
	ApplyProposalRequest,
	HealingOverviewResponse,
	HealingProposalResponse,
)
from app.budgets.healing.service import (
	InvalidTransferPlanError,
	ProposalNotFoundError,
	ProposalStateError,
	apply_proposal,
	dismiss_proposal,
	evaluate_user_budgets,
	get_healing_overview,
	revert_proposal,
)
from app.db.database import get_db

router = APIRouter(prefix="/budgets/healing", tags=["budget-healing"])


@router.get("/proposals", response_model=HealingOverviewResponse)
async def list_healing_proposals(
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	month: Annotated[
		date | None,
		Query(description="Any date in the month to inspect. Defaults to current month."),
	] = None,
) -> HealingOverviewResponse:
	return await get_healing_overview(db, current_user.userid, month)


@router.post("/evaluate", response_model=HealingOverviewResponse)
async def evaluate_healing(
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	month: Annotated[
		date | None,
		Query(description="Any date in the month to evaluate. Defaults to current month."),
	] = None,
) -> HealingOverviewResponse:
	return await evaluate_user_budgets(db, current_user.userid, month)


@router.post("/proposals/{proposal_id}/apply", response_model=HealingProposalResponse)
async def post_apply_proposal(
	proposal_id: int,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
	payload: ApplyProposalRequest | None = Body(default=None),
) -> HealingProposalResponse:
	try:
		transfers = payload.transfers if payload is not None else None
		return await apply_proposal(db, current_user.userid, proposal_id, transfers)
	except ProposalNotFoundError:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Healing proposal not found",
		)
	except ProposalStateError as exc:
		raise HTTPException(
			status_code=status.HTTP_409_CONFLICT,
			detail=str(exc),
		)
	except InvalidTransferPlanError as exc:
		raise HTTPException(
			status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
			detail=str(exc),
		)


@router.post("/proposals/{proposal_id}/dismiss", response_model=HealingProposalResponse)
async def post_dismiss_proposal(
	proposal_id: int,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> HealingProposalResponse:
	try:
		return await dismiss_proposal(db, current_user.userid, proposal_id)
	except ProposalNotFoundError:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Healing proposal not found",
		)
	except ProposalStateError as exc:
		raise HTTPException(
			status_code=status.HTTP_409_CONFLICT,
			detail=str(exc),
		)


@router.post("/proposals/{proposal_id}/revert", response_model=HealingProposalResponse)
async def post_revert_proposal(
	proposal_id: int,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> HealingProposalResponse:
	try:
		return await revert_proposal(db, current_user.userid, proposal_id)
	except ProposalNotFoundError:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Healing proposal not found",
		)
	except ProposalStateError as exc:
		raise HTTPException(
			status_code=status.HTTP_409_CONFLICT,
			detail=str(exc),
		)
