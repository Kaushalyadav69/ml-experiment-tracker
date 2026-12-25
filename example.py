"""Teaches a tiny model with four different step sizes and documents the result.

Plain Python, made-up data (two overlapping point clouds), nothing to install.
"""
import json
import math
import random
from pathlib import Path

import mltrack

SEED, EPOCHS = 7, 40


def make_data(n, rng):
    return [((rng.gauss(2 * y - 1, 1.2), rng.gauss(2 * y - 1, 1.2)), y)
            for y in (i % 2 for i in range(n))]


def predict(w, x):
    z = w[0] * x[0] + w[1] * x[1] + w[2]
    return 1 / (1 + math.exp(-max(-60, min(60, z))))


def loss(w, data):
    return -sum(math.log(max(1e-12, predict(w, x) if y else 1 - predict(w, x)))
                for x, y in data) / len(data)


def accuracy(w, data):
    return sum((predict(w, x) > 0.5) == bool(y) for x, y in data) / len(data)


rng = random.Random(SEED)
train, val = make_data(400, rng), make_data(200, rng)
Path("models").mkdir(exist_ok=True)

STEPS = {"Tiny steps": 0.01, "Small steps": 0.05, "Medium steps": 0.2, "Big steps": 1.0}

for name, lr in STEPS.items():
    params = {"learning_rate": lr, "epochs": EPOCHS, "seed": SEED, "model": "logistic regression"}
    with mltrack.run("blue-or-orange", name=name, params=params,
                     notes="The model learns to tell blue dots from orange dots. The dots are made up by the program.") as run:
        w = [0.0, 0.0, 0.0]
        for epoch in range(1, EPOCHS + 1):
            grad = [0.0, 0.0, 0.0]
            for x, y in train:
                err = predict(w, x) - y
                for i, v in enumerate((*x, 1)):
                    grad[i] += err * v / len(train)
            w = [a - lr * g for a, g in zip(w, grad)]
            run.log(epoch, train_loss=loss(w, train), val_loss=loss(w, val),
                    val_accuracy=accuracy(w, val))
        model = Path("models") / f"{name.lower().replace(' ', '-')}.json"
        model.write_text(json.dumps(w))
        run.artifact(model)

for path in mltrack.write_report(mltrack.Store(), "blue-or-orange"):
    print("Wrote", path)
