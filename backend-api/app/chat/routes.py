from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials

from app.auth.dependencies import CurrentUser, bearer_scheme
from app.chat.schemas import ChatRequest
from app.chat.service import stream_chat_response

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("")
async def chat_with_marty(
  body: ChatRequest,
  current_user: CurrentUser,
  credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
):
  token = credentials.credentials if credentials else None
  if not token:
    raise HTTPException(status_code=401, detail="Bearer access token required")

  return StreamingResponse(
    stream_chat_response(
      message=body.message,
      history=body.history,
      access_token=token,
    ),
    media_type="text/event-stream",
    headers={
      "Cache-Control": "no-cache",
      "Connection": "close",
      "X-Accel-Buffering": "no",
    },
  )
