"""Pixel checks on screenshots: is the picture drawn, and does it change."""

import io

import numpy as np
from PIL import Image


def load(png: bytes) -> np.ndarray:
    return np.asarray(Image.open(io.BytesIO(png)).convert("RGB"), dtype=np.float32)


def spread(img: np.ndarray) -> float:
    """Standard deviation of the luminance: 0 for one flat color."""
    return float((img @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).std())


def change(a: np.ndarray, b: np.ndarray) -> float:
    """Mean absolute difference per channel (0 to 255) between two screenshots of the same size."""
    return float(np.abs(a - b).mean())
