import pytest

from app.rag import chunk_text


def test_chunks_overlap():
    chunks = chunk_text("a" * 1000, size=800, overlap=100)
    assert len(chunks) == 2


@pytest.mark.parametrize("size", [100, 400])
def test_chunk_sizes(size):
    assert all(len(c) <= size for c in chunk_text("b" * 1000, size=size, overlap=10))
