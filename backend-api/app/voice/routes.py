from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.security import HTTPAuthorizationCredentials

from app.auth.dependencies import CurrentUser, bearer_scheme
from app.auth.security import create_access_token
from app.voice.schemas import VoiceTicketResponse
from app.voice.service import create_voice_ticket, resolve_voice_ws_url

router = APIRouter(prefix="/voice", tags=["voice"])


@router.post("/ticket", response_model=VoiceTicketResponse)
async def request_voice_ticket(
  request: Request,
  current_user: CurrentUser,
  credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)] = None,
) -> VoiceTicketResponse:
  token = credentials.credentials if credentials else create_access_token(current_user.userid)
  ticket = create_voice_ticket(current_user.userid, user_token=token, expires_seconds=60)
  client_host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.hostname
  voice_url = resolve_voice_ws_url(client_host=client_host)
  return VoiceTicketResponse(
    ticket=ticket,
    voice_url=voice_url,
    expires_in=60,
  )
