"""Static contract and import checks. Does not open a database."""

import ast
import builtins
import symtable
import json
from pathlib import Path
from graphlib import TopologicalSorter

HERE = Path(__file__).resolve().parent
package = HERE / "plyt"
modules = {
    f.stem: ast.parse(f.read_text("utf8"), filename=str(f))
    for f in package.glob("*.py")
    if f.stem != "__init__"
}
dependencies = {}


def references(table):
    names = {
        s.get_name() for s in table.get_symbols() if s.is_global() and s.is_referenced()
    }
    for child in table.get_children():
        names.update(references(child))
    return names


for name, tree in modules.items():
    path = package / (name + ".py")
    symbols = symtable.symtable(path.read_text("utf8"), str(path), "exec")
    missing = (
        references(symbols)
        - {s.get_name() for s in symbols.get_symbols() if s.is_local()}
        - set(dir(builtins))
        - {"__file__"}
    )
    assert not missing, (name, missing)
    dependencies[name] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            assert all(x.name != "server" for x in node.names), name
        if not isinstance(node, ast.ImportFrom):
            continue
        assert node.module != "server" and all(x.name != "*" for x in node.names)
        if node.level:
            dependencies[name].update(
                [node.module] if node.module else [x.name for x in node.names]
            )
    assert dependencies[name] <= modules.keys(), name
order = list(TopologicalSorter(dependencies).static_order())

routes = json.loads((HERE / "routes.json").read_text("utf8"))
spec = json.loads((HERE / "spec.json").read_text("utf8"))
handlers = next(
    node.value
    for node in modules["registry"].body
    if isinstance(node, ast.Assign) and node.targets[0].id == "HANDLERS"
)
ids = [key.value for key in handlers.keys]
assert len(set(ids)) == len(ids) == 89
assert set(ids) == set(map(int, routes))
for operation, handler in zip(ids, handlers.values):
    module = handler.value.id
    assert any(
        isinstance(node, ast.AsyncFunctionDef) and node.name == handler.attr
        for node in modules[module].body
    ), module
    method, path, *_ = routes[str(operation)]
    assert spec["paths"][path][method.lower()]["operationId"] == f"HTTP-{operation:03d}"
print(
    f"PASS {len(order)} modules, no relative import cycles, {len(ids)} unique HTTP handlers"
)
