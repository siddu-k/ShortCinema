from pydantic import BaseModel, ConfigDict, Field


class MovieBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = Field(..., min_length=1, max_length=2000)
    genre: str = Field(..., min_length=1, max_length=100)


class MovieCreate(MovieBase):
    pass


class MovieResponse(MovieBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    video_filename: str | None = None
    video_url: str | None = None
