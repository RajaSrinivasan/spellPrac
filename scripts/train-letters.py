"""Train a tiny EMNIST-letter CNN and write src/ink-model.ts plus test bitmaps.

The network matches src/ink.ts: two 5x5 convolutions, 2x2 max-pools, then a
linear layer over 26 letters. Inputs are binary. Training mixes EMNIST Letters
(oriented upright) with block-letter fonts and stick letters, so a thick mark
from a child is closer to what the model has seen.
"""

from __future__ import annotations

import base64
import math
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image, ImageDraw, ImageFont
from torchvision.datasets import EMNIST

ROOT = Path(__file__).resolve().parents[1]
DATA = Path("/tmp/emnist-data")
MODEL_PATH = ROOT / "src" / "ink-model.ts"
SAMPLES_PATH = ROOT / "tests" / "letter-samples.ts"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


class TinyLetters(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.conv1 = nn.Conv2d(1, 8, 5)
        self.conv2 = nn.Conv2d(8, 16, 5)
        self.fc = nn.Linear(16 * 4 * 4, 26)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = F.relu(self.conv1(x))
        x = F.max_pool2d(x, 2)
        x = F.relu(self.conv2(x))
        x = F.max_pool2d(x, 2)
        return self.fc(torch.flatten(x, 1))


def load_emnist() -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
    train = EMNIST(str(DATA), split="letters", train=True, download=False)
    test = EMNIST(str(DATA), split="letters", train=False, download=False)

    def pack(ds: EMNIST) -> tuple[torch.Tensor, torch.Tensor]:
        # NIST stores letters transposed. rot90 k=-1 stands them upright.
        images = torch.rot90(ds.data, k=-1, dims=(1, 2)).float().div_(255.0)
        images = (images > 0.45).float().unsqueeze(1)
        labels = ds.targets.long() - 1
        return images, labels

    train_x, train_y = pack(train)
    test_x, test_y = pack(test)
    return train_x, train_y, test_x, test_y


def augment(images: torch.Tensor, degrees: float = 18, shift: float = 0.16) -> torch.Tensor:
    count = images.shape[0]
    angles = (torch.rand(count) * 2 - 1) * math.radians(degrees)
    scales = 0.82 + torch.rand(count) * 0.36
    cos = torch.cos(angles) / scales
    sin = torch.sin(angles) / scales
    theta = torch.zeros(count, 2, 3)
    theta[:, 0, 0] = cos
    theta[:, 0, 1] = -sin
    theta[:, 1, 0] = sin
    theta[:, 1, 1] = cos
    theta[:, 0, 2] = (torch.rand(count) * 2 - 1) * shift
    theta[:, 1, 2] = (torch.rand(count) * 2 - 1) * shift
    grid = F.affine_grid(theta, images.shape, align_corners=False)
    warped = F.grid_sample(images, grid, align_corners=False, padding_mode="zeros")
    thick = F.max_pool2d(warped, 3, stride=1, padding=1)
    thin = 1 - F.max_pool2d(1 - warped, 3, stride=1, padding=1)
    choice = torch.rand(count, 1, 1, 1)
    mixed = torch.where(choice < 0.4, thick, torch.where(choice < 0.55, thin, warped))
    return (mixed > 0.4).float()


def stroke(image: np.ndarray, points: list[tuple[float, float]], radius: float) -> None:
    height, width = image.shape
    yy, xx = np.ogrid[0:height, 0:width]
    for start, end in zip(points, points[1:]):
        dist = math.hypot(end[0] - start[0], end[1] - start[1])
        steps = max(1, int(math.ceil(dist / max(0.4, radius * 0.45))))
        for step in range(steps + 1):
            t = step / steps
            x = start[0] + (end[0] - start[0]) * t
            y = start[1] + (end[1] - start[1]) * t
            image[(yy + 0.5 - y) ** 2 + (xx + 0.5 - x) ** 2 <= radius * radius] = 1


def norm_point(x: float, y: float, jitter: float) -> tuple[float, float]:
    jx = (np.random.random() * 2 - 1) * jitter
    jy = (np.random.random() * 2 - 1) * jitter
    return (14 + x * 9 + jx, 14 + y * 10 + jy)


# Uppercase stick letters in a -1..1 box. Positive y is down.
STICKS: dict[str, list[list[tuple[float, float]]]] = {
    "A": [[(-0.7, 0.85), (0, -0.9), (0.7, 0.85)], [(-0.38, 0.2), (0.38, 0.2)]],
    "B": [[(-0.55, -0.85), (-0.55, 0.85)], [(-0.55, -0.85), (0.2, -0.9), (0.6, -0.55), (0.15, -0.08), (-0.55, -0.05)], [(-0.55, -0.05), (0.25, 0.05), (0.65, 0.45), (0.15, 0.88), (-0.55, 0.85)]],
    "C": [[(0.55, -0.55), (0.15, -0.9), (-0.4, -0.8), (-0.7, -0.25), (-0.7, 0.3), (-0.35, 0.85), (0.2, 0.85), (0.6, 0.5)]],
    "D": [[(-0.55, -0.85), (-0.55, 0.85)], [(-0.55, -0.85), (0.15, -0.9), (0.65, -0.3), (0.65, 0.35), (0.1, 0.88), (-0.55, 0.85)]],
    "E": [[(0.55, -0.85), (-0.55, -0.85), (-0.55, 0.85), (0.55, 0.85)], [(-0.55, 0), (0.35, 0)]],
    "F": [[(-0.55, 0.85), (-0.55, -0.85), (0.55, -0.85)], [(-0.55, -0.05), (0.3, -0.05)]],
    "G": [[(0.45, -0.55), (0.05, -0.9), (-0.45, -0.75), (-0.7, -0.15), (-0.65, 0.45), (-0.2, 0.88), (0.4, 0.75), (0.55, 0.25), (0.05, 0.2)]],
    "H": [[(-0.6, -0.9), (-0.6, 0.9)], [(0.6, -0.9), (0.6, 0.9)], [(-0.6, 0), (0.6, 0)]],
    "I": [[(-0.4, -0.85), (0.4, -0.85)], [(0, -0.85), (0, 0.85)], [(-0.4, 0.85), (0.4, 0.85)]],
    "J": [[(0.15, -0.9), (0.15, 0.45), (-0.15, 0.85), (-0.6, 0.7), (-0.65, 0.3)]],
    "K": [[(-0.6, -0.9), (-0.6, 0.9)], [(0.55, -0.85), (-0.55, 0.05)], [(-0.15, -0.15), (0.6, 0.9)]],
    "L": [[(-0.5, -0.9), (-0.5, 0.85), (0.6, 0.85)]],
    "M": [[(-0.75, 0.9), (-0.75, -0.85), (0, 0.15), (0.75, -0.85), (0.75, 0.9)]],
    "N": [[(-0.65, 0.9), (-0.65, -0.85), (0.65, 0.9), (0.65, -0.9)]],
    "O": [[(0, -0.9), (0.65, -0.5), (0.7, 0.15), (0.35, 0.85), (-0.35, 0.85), (-0.7, 0.15), (-0.65, -0.5), (0, -0.9)]],
    "P": [[(-0.55, 0.9), (-0.55, -0.85)], [(-0.55, -0.85), (0.25, -0.9), (0.65, -0.5), (0.2, -0.05), (-0.55, -0.05)]],
    "Q": [[(0, -0.85), (0.6, -0.45), (0.65, 0.15), (0.25, 0.75), (-0.35, 0.75), (-0.65, 0.1), (-0.6, -0.45), (0, -0.85)], [(0.15, 0.35), (0.65, 0.9)]],
    "R": [[(-0.55, 0.9), (-0.55, -0.85)], [(-0.55, -0.85), (0.25, -0.9), (0.65, -0.5), (0.15, -0.05), (-0.55, 0.0)], [(-0.05, 0.0), (0.6, 0.9)]],
    "S": [[(0.55, -0.65), (0.05, -0.9), (-0.45, -0.7), (-0.4, -0.3), (0.2, -0.1), (0.6, 0.2), (0.4, 0.75), (-0.1, 0.9), (-0.6, 0.6)]],
    "T": [[(-0.7, -0.8), (0.7, -0.8)], [(0, -0.8), (0, 0.9)]],
    "U": [[(-0.6, -0.9), (-0.6, 0.35), (-0.25, 0.85), (0.3, 0.85), (0.6, 0.3), (0.6, -0.9)]],
    "V": [[(-0.7, -0.9), (0, 0.9), (0.7, -0.9)]],
    "W": [[(-0.8, -0.85), (-0.45, 0.9), (0, -0.15), (0.45, 0.9), (0.8, -0.85)]],
    "X": [[(-0.65, -0.85), (0.65, 0.9)], [(0.65, -0.85), (-0.65, 0.9)]],
    "Y": [[(-0.65, -0.9), (0, -0.05)], [(0.65, -0.9), (0, -0.05), (0, 0.9)]],
    "Z": [[(-0.65, -0.8), (0.65, -0.8), (-0.6, 0.85), (0.65, 0.85)]],
}


def stick_letter(label: int, jitter: float, radius: float) -> torch.Tensor:
    image = np.zeros((28, 28), dtype=np.float32)
    letter = chr(ord("A") + label)
    for path in STICKS[letter]:
        stroke(image, [norm_point(x, y, jitter) for x, y in path], radius)
    return torch.from_numpy(image)


def font_letter(label: int, upper: bool) -> torch.Tensor:
    image = Image.new("L", (28, 28), 0)
    draw = ImageDraw.Draw(image)
    size = int(np.random.randint(17, 23))
    font = ImageFont.truetype(FONT, size=size)
    char = chr(ord("A" if upper else "a") + label)
    bbox = draw.textbbox((0, 0), char, font=font)
    width = bbox[2] - bbox[0]
    height = bbox[3] - bbox[1]
    x = (28 - width) / 2 - bbox[0] + float(np.random.uniform(-1.5, 1.5))
    y = (28 - height) / 2 - bbox[1] + float(np.random.uniform(-1.5, 1.5))
    draw.text((x, y), char, fill=255, font=font)
    arr = np.array(image, dtype=np.float32) / 255.0
    return torch.from_numpy((arr > 0.4).astype(np.float32))


def build_bank(count: int) -> tuple[torch.Tensor, torch.Tensor]:
    images = torch.zeros(count, 1, 28, 28)
    labels = torch.randint(0, 26, (count,))
    for index in range(count):
        label = int(labels[index])
        roll = np.random.random()
        if roll < 0.45:
            images[index, 0] = stick_letter(label, jitter=1.15, radius=1.15 + np.random.random() * 0.7)
        elif roll < 0.8:
            images[index, 0] = font_letter(label, upper=True)
        else:
            images[index, 0] = font_letter(label, upper=False)
    return images, labels


def write_array(name: str, values: list[float]) -> str:
    body = ",".join(f"{value:.5f}" for value in values)
    return f"export const {name} = new Float32Array([{body}]);\n"


def accuracy(model: TinyLetters, images: torch.Tensor, labels: torch.Tensor) -> float:
    correct = 0
    seen = 0
    with torch.no_grad():
        for start in range(0, images.shape[0], 512):
            logits = model(images[start : start + 512])
            correct += int((logits.argmax(1) == labels[start : start + 512]).sum())
            seen += int(labels[start : start + 512].shape[0])
    return correct / max(1, seen)


def main() -> None:
    train_x, train_y, test_x, test_y = load_emnist()
    print(f"emnist train {tuple(train_x.shape)} test {tuple(test_x.shape)}")
    bank_x, bank_y = build_bank(8000)
    model = TinyLetters()
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    loss_fn = nn.CrossEntropyLoss()
    batch = 128

    for epoch in range(6):
        model.train()
        order = torch.randperm(train_x.shape[0])
        total = 0.0
        seen = 0
        for start in range(0, train_x.shape[0], batch):
            index = order[start : start + batch]
            images = augment(train_x[index])
            labels = train_y[index]
            pick = torch.randint(0, bank_x.shape[0], (48,))
            extra_x = augment(bank_x[pick], degrees=12, shift=0.1)
            extra_y = bank_y[pick]
            images = torch.cat([images, extra_x], 0)
            labels = torch.cat([labels, extra_y], 0)
            optimizer.zero_grad()
            loss = loss_fn(model(images), labels)
            loss.backward()
            optimizer.step()
            total += float(loss) * images.shape[0]
            seen += images.shape[0]
        model.eval()
        emnist_acc = accuracy(model, test_x, test_y)
        stick_x = torch.zeros(26 * 8, 1, 28, 28)
        stick_y = torch.arange(26).repeat_interleave(8)
        for index in range(stick_x.shape[0]):
            stick_x[index, 0] = stick_letter(int(stick_y[index]), jitter=0.6, radius=1.35)
        stick_acc = accuracy(model, stick_x, stick_y)
        font_x = torch.stack([font_letter(letter, True) for letter in range(26)]).unsqueeze(1)
        font_acc = accuracy(model, font_x, torch.arange(26))
        print(f"epoch {epoch + 1} loss {total / seen:.4f} emnist {emnist_acc:.3f} sticks {stick_acc:.3f} font {font_acc:.3f}")

    model.eval()
    MODEL_PATH.write_text(
        "/** Generated by scripts/train-letters.py. Binary EMNIST-letter CNN, channels-first. */\n"
        + write_array("conv1w", model.conv1.weight.detach().flatten().tolist())
        + write_array("conv1b", model.conv1.bias.detach().flatten().tolist())
        + write_array("conv2w", model.conv2.weight.detach().flatten().tolist())
        + write_array("conv2b", model.conv2.bias.detach().flatten().tolist())
        + write_array("fcw", model.fc.weight.detach().flatten().tolist())
        + write_array("fcb", model.fc.bias.detach().flatten().tolist()),
        encoding="utf-8",
    )

    chosen: list[tuple[str, torch.Tensor, float]] = []
    with torch.no_grad():
        logits = model(test_x)
        probs = torch.softmax(logits, 1)
        for letter in range(26):
            pool = (test_y == letter).nonzero().flatten()
            scores = probs[pool, letter]
            best = pool[int(scores.argmax())]
            chosen.append((chr(ord("a") + letter), test_x[best, 0], float(probs[best, letter])))
            image = stick_letter(letter, jitter=0.35, radius=1.45).unsqueeze(0).unsqueeze(0)
            prob = torch.softmax(model(image), 1)[0]
            guess = int(prob.argmax())
            if guess == letter and float(prob[guess]) >= 0.7:
                chosen.append((chr(ord("a") + letter), image[0, 0], float(prob[guess])))
            else:
                print(f"stick {chr(ord('A') + letter)} -> {chr(ord('a') + guess)} {float(prob.max()):.2f}")

    lines = [
        "/** 28x28 binary letters the bundled model should read. Generated with the weights. */",
        "export interface LetterSample { letter: string; confidence: number; pixels: string }",
        "export const letterSamples: LetterSample[] = [",
    ]
    for letter, image, confidence in chosen:
        raw = bytes(int(value) for value in image.flatten().tolist())
        lines.append(
            f'  {{ letter: "{letter}", confidence: {confidence:.4f}, pixels: "{base64.b64encode(raw).decode()}" }},'
        )
    lines.append("];")
    lines.append("")
    SAMPLES_PATH.write_text("\n".join(lines), encoding="utf-8")
    weak = [letter for letter, _image, confidence in chosen if confidence < 0.6]
    print(f"wrote {MODEL_PATH} and {SAMPLES_PATH} ({len(chosen)} samples)")
    if weak:
        raise SystemExit(f"low-confidence samples: {weak}")


if __name__ == "__main__":
    main()
