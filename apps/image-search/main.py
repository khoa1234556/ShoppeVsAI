import asyncio
import hmac
import io
import json
import os
import re
import warnings
from contextlib import asynccontextmanager
from typing import Annotated, Any

import httpx
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sentence_transformers import SentenceTransformer, util

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 128 * 1024
MAX_IMAGE_PIXELS = 20_000_000
MAX_CANDIDATES = 100
MAX_CANDIDATE_BYTES = 768 * 1024
MEDIA_PATH_PATTERN = re.compile(r"^/uploads/([A-Za-z0-9][A-Za-z0-9._-]{0,254})$")
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP", "GIF"}
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
warnings.simplefilter("error", Image.DecompressionBombWarning)


class MediaCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: str = Field(min_length=1, max_length=64)
    media_url: str = Field(min_length=1, max_length=300)


class CandidateList(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[MediaCandidate] = Field(max_length=MAX_CANDIDATES)


class RequestTooLarge(Exception):
    pass


class RequestSizeLimitMiddleware:
    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] != "http" or scope.get("path") != "/search":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers", []))
        content_length = headers.get(b"content-length")
        if content_length:
            try:
                if int(content_length) > MAX_REQUEST_BYTES:
                    await self._reject(send)
                    return
            except ValueError:
                await self._reject(send)
                return

        received = 0

        async def limited_receive() -> dict[str, Any]:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > MAX_REQUEST_BYTES:
                    raise RequestTooLarge
            return message

        try:
            await self.app(scope, limited_receive, send)
        except RequestTooLarge:
            await self._reject(send)

    @staticmethod
    async def _reject(send: Any) -> None:
        body = b'{"detail":"Request body exceeds the allowed size."}'
        await send(
            {
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"content-length", str(len(body)).encode("ascii")),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body})


def decode_image(data: bytes) -> Image.Image:
    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(status_code=415, detail="Unsupported image format.")
            if source.width * source.height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="Image dimensions exceed the allowed limit.")
            source.seek(0)
            source.load()
            return source.convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid supported image.") from None


def validate_candidate_path(path: str) -> str:
    match = MEDIA_PATH_PATTERN.fullmatch(path)
    if not match or ".." in match.group(1):
        raise HTTPException(status_code=422, detail="Invalid product media path.")
    return path


async def fetch_candidate_image(client: httpx.AsyncClient, path: str) -> Image.Image | None:
    media_base_url = os.environ.get("IMAGE_SEARCH_MEDIA_BASE_URL", "").rstrip("/")
    if not media_base_url:
        raise HTTPException(status_code=503, detail="IMAGE_SEARCH_MEDIA_BASE_URL is not configured.")

    try:
        async with client.stream("GET", f"{media_base_url}{validate_candidate_path(path)}") as response:
            if response.status_code != 200 or not response.headers.get("content-type", "").startswith("image/"):
                return None
            content_length = response.headers.get("content-length")
            if content_length and int(content_length) > MAX_CANDIDATE_BYTES:
                return None
            chunks: list[bytes] = []
            size = 0
            async for chunk in response.aiter_bytes():
                size += len(chunk)
                if size > MAX_CANDIDATE_BYTES:
                    return None
                chunks.append(chunk)
        try:
            return decode_image(b"".join(chunks))
        except HTTPException:
            return None
    except (httpx.HTTPError, ValueError):
        return None


@asynccontextmanager
async def lifespan(app: FastAPI):
    api_key = os.environ.get("IMAGE_SEARCH_API_KEY")
    if not api_key:
        raise RuntimeError("IMAGE_SEARCH_API_KEY must be configured.")
    if not os.environ.get("IMAGE_SEARCH_MEDIA_BASE_URL"):
        raise RuntimeError("IMAGE_SEARCH_MEDIA_BASE_URL must be configured.")

    model_name = os.environ.get("IMAGE_SEARCH_MODEL", "sentence-transformers/clip-ViT-B-32")
    model_cache = os.environ.get("IMAGE_SEARCH_MODEL_CACHE")
    app.state.model = SentenceTransformer(
        model_name,
        device=os.environ.get("IMAGE_SEARCH_DEVICE", "cpu"),
        cache_folder=model_cache,
    )
    app.state.api_key = api_key
    yield


app = FastAPI(title="Local Visual Product Search", lifespan=lifespan)
app.add_middleware(RequestSizeLimitMiddleware)


@app.get("/health")
async def health(request: Request) -> dict[str, str]:
    return {"status": "ok" if hasattr(request.app.state, "model") else "loading"}


@app.post("/search")
async def search_products(
    request: Request,
    file: Annotated[UploadFile, File()],
    candidates: Annotated[str, Form()],
) -> dict[str, list[dict[str, float | str]]]:
    supplied_key = request.headers.get("authorization", "")
    expected_key = f"Bearer {request.app.state.api_key}"
    if not hmac.compare_digest(supplied_key, expected_key):
        raise HTTPException(status_code=401, detail="Unauthorized.")

    image_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds the 5 MB limit.")
    query_image = decode_image(image_bytes)
    await file.close()

    try:
        candidate_list = CandidateList.model_validate(json.loads(candidates))
    except (json.JSONDecodeError, ValidationError):
        raise HTTPException(status_code=422, detail="Invalid product candidates.") from None

    if not candidate_list.items:
        return {"results": []}

    timeout = httpx.Timeout(8.0, connect=3.0)
    semaphore = asyncio.Semaphore(8)

    async def fetch_limited(path: str) -> Image.Image | None:
        async with semaphore:
            return await fetch_candidate_image(client, path)

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False, trust_env=False) as client:
        images = await asyncio.gather(
            *(fetch_limited(candidate.media_url) for candidate in candidate_list.items)
        )

    available = [
        (candidate.product_id, image)
        for candidate, image in zip(candidate_list.items, images)
        if image is not None
    ]
    if not available:
        return {"results": []}

    encoded = request.app.state.model.encode(
        [query_image, *(image for _, image in available)],
        convert_to_tensor=True,
        normalize_embeddings=True,
        batch_size=16,
        show_progress_bar=False,
    )
    similarities = util.cos_sim(encoded[0], encoded[1:])[0].cpu().tolist()
    ranked = sorted(
        (
            {"product_id": product_id, "score": float(score)}
            for (product_id, _), score in zip(available, similarities)
        ),
        key=lambda result: result["score"],
        reverse=True,
    )
    return {"results": ranked[:20]}
