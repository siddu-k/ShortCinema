from sqlalchemy import Column, Integer, String

from app.database.database import Base


class Movie(Base):
    __tablename__ = "movies"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(String(2000), nullable=False)
    genre = Column(String(100), nullable=False)
    video_filename = Column(String(300), nullable=True)
