"""Regenerate HTTP metadata from the checked-in contract. Requires PyYAML."""
from pathlib import Path
import json
import sys

import yaml

here = Path(__file__).resolve().parent
doc = here.parents[1] / "docs/api/v1.2/openapi.yaml"
spec = yaml.safe_load(doc.read_text(encoding="utf8"))
routes = {}
for path, methods in spec["paths"].items():
    for method, op in methods.items():
        ident = str(int(op["operationId"].split("-")[1]))
        assert ident not in routes
        routes[ident] = [
            method.upper(),
            path,
            any(x["name"] == "Idempotency-Key" for x in op.get("parameters", [])),
            next(iter(op["responses"])),
        ]
assert len(routes) == 81
(here / "spec.json").write_text(json.dumps(spec), encoding="utf8")
for folder in [here, *map(Path, sys.argv[1:])]:
    (folder / "routes.json").write_text(json.dumps(routes, indent=1), encoding="utf8")
