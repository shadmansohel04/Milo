from pydantic import BaseModel


class VoiceTicketResponse(BaseModel):
  ticket: str
  voice_url: str
  expires_in: int
