from fastapi import FastAPI
from pydantic import BaseModel

from app.rag import answer

app = FastAPI(title="support-assistant")


class Question(BaseModel):
    text: str


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/query")
def query(question: Question) -> dict:
    return {"answer": answer(question.text)}
