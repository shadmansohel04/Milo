from datetime import date
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import CurrentUser
from app.budgets.healing.schemas import (
	ApplyProposalRequest,
	DismissProposalRequest,
	HealingOverviewResponse,
	HealingPreferenceCreate,
	HealingPreferenceResponse,
	HealingProposalResponse,
	HealingSettingsUpdate,
	RecurringCommitmentResponse,
	RecurringCommitmentUpdate,
)
from app.budgets.healing.service import (
	CommitmentNotFoundError,
	InvalidTransferPlanError,
	ProposalNotFoundError,
	ProposalStateError,
	apply_proposal,
	dismiss_proposal,
	evaluate_user_budgets,
	get_healing_overview,
	get_healing_preferences,
	list_recurring_commitments,
	revert_proposal,
	save_healing_preference,
	update_healing_settings,
	update_recurring_commitment,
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
	payload: DismissProposalRequest | None = Body(default=None),
) -> HealingProposalResponse:
	try:
		reason = payload.reason if payload is not None else None
		return await dismiss_proposal(db, current_user.userid, proposal_id, reason=reason)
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
	payload: DismissProposalRequest | None = Body(default=None),
) -> HealingProposalResponse:
	try:
		reason = payload.reason if payload is not None else None
		return await revert_proposal(db, current_user.userid, proposal_id, reason=reason)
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


@router.get("/preferences", response_model=HealingPreferenceResponse)
async def get_preferences(
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> HealingPreferenceResponse:
	return await get_healing_preferences(db, current_user.userid)


@router.post("/preferences", response_model=HealingPreferenceResponse)
async def post_preference(
	payload: HealingPreferenceCreate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> HealingPreferenceResponse:
	return await save_healing_preference(db, current_user.userid, payload)


@router.patch("/settings", response_model=HealingPreferenceResponse)
async def patch_settings(
	payload: HealingSettingsUpdate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> HealingPreferenceResponse:
	return await update_healing_settings(db, current_user.userid, payload)


@router.get("/recurring", response_model=list[RecurringCommitmentResponse])
async def get_recurring_commitments(
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> list[RecurringCommitmentResponse]:
	return await list_recurring_commitments(db, current_user.userid)


@router.patch("/recurring/{commitment_id}", response_model=RecurringCommitmentResponse)
async def patch_recurring_commitment(
	commitment_id: int,
	payload: RecurringCommitmentUpdate,
	current_user: CurrentUser,
	db: Annotated[AsyncSession, Depends(get_db)],
) -> RecurringCommitmentResponse:
	try:
		return await update_recurring_commitment(
			db, current_user.userid, commitment_id, payload
		)
	except CommitmentNotFoundError:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Recurring commitment not found",
		)
