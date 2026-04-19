from pathlib import Path
import shutil
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.auth.security import get_current_user
from app.database.database import get_db
from app.models.movie import Movie
from app.models.user import User
from app.schemas.movie import MovieCreate, MovieResponse

router = APIRouter(prefix="/movies", tags=["movies"])
UPLOADS_DIR = Path(__file__).resolve().parents[1] / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def _serialize_movie(movie: Movie) -> MovieResponse:
    video_url = f"/uploads/{movie.video_filename}" if movie.video_filename else None
    return MovieResponse(
        id=movie.id,
        title=movie.title,
        description=movie.description,
        genre=movie.genre,
        video_filename=movie.video_filename,
        video_url=video_url,
    )


@router.post("/", response_model=MovieResponse, status_code=status.HTTP_201_CREATED)
def create_movie_endpoint(
    payload: MovieCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MovieResponse:
    movie = Movie(
        title=payload.title,
        description=payload.description,
        genre=payload.genre,
    )
    db.add(movie)
    db.commit()
    db.refresh(movie)
    return _serialize_movie(movie)


@router.post("/upload", response_model=MovieResponse, status_code=status.HTTP_201_CREATED)
def create_movie_with_video_endpoint(
    title: str = Form(...),
    description: str = Form(...),
    genre: str = Form(...),
    video_file: UploadFile | None = File(default=None),
    file: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MovieResponse:
    selected_video = video_file or file
    if selected_video is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Video file is required")

    file_extension = Path(selected_video.filename or "video.mp4").suffix
    safe_filename = f"{uuid.uuid4().hex}{file_extension}"
    destination_path = UPLOADS_DIR / safe_filename

    with destination_path.open("wb") as buffer:
        shutil.copyfileobj(selected_video.file, buffer)

    movie = Movie(
        title=title,
        description=description,
        genre=genre,
        video_filename=safe_filename,
    )
    db.add(movie)
    db.commit()
    db.refresh(movie)
    return _serialize_movie(movie)


@router.get("/", response_model=list[MovieResponse])
def get_all_movies_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[MovieResponse]:
    movies = db.query(Movie).all()
    return [_serialize_movie(movie) for movie in movies]


@router.get("/{movie_id}", response_model=MovieResponse)
def get_movie_by_id_endpoint(
    movie_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MovieResponse:
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if movie is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Movie not found")
    return _serialize_movie(movie)


@router.delete("/{movie_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_movie_by_id_endpoint(
    movie_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    movie = db.query(Movie).filter(Movie.id == movie_id).first()
    if movie is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Movie not found")

    db.delete(movie)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
