"""Статическая проверка генераторов контента (scripts/*.py) без исходных PDF.

- каждый скрипт компилируется (синтаксис);
- в словарях-литералах нет повторяющихся ключей: в Python поздний ключ молча
  затирает ранний, и опубликованные данные расходятся с генератором;
- проверенные ответы ЦНС (ANSWER_OVERRIDES и вызовы add_overrides) не задают
  один вопрос дважды.

Запуск: python scripts/check_generators.py  (CI: job «Python generator syntax»).
"""
import ast
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
errors = []


def const_keys(node):
    return [(k.value, k.lineno) for k in node.keys if isinstance(k, ast.Constant)]


for path in sorted((ROOT / 'scripts').glob('*.py')):
    rel = path.relative_to(ROOT)
    source = path.read_text(encoding='utf8')
    try:
        tree = ast.parse(source, str(rel))
        compile(source, str(rel), 'exec')
    except SyntaxError as e:
        errors.append('%s:%s: синтаксическая ошибка: %s' % (rel, e.lineno, e.msg))
        continue
    for node in ast.walk(tree):
        if isinstance(node, ast.Dict):
            seen = {}
            for key, line in const_keys(node):
                if key in seen:
                    errors.append('%s:%d: ключ %r повторяется (первый — строка %d)' % (rel, line, key, seen[key]))
                else:
                    seen[key] = line
    if path.name == 'extract_cns_theory.py':
        seen = {}
        for node in tree.body:
            value = None
            if isinstance(node, ast.Assign) and any(getattr(t, 'id', '') == 'ANSWER_OVERRIDES' for t in node.targets):
                value = node.value
            elif isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
                func = node.value.func
                if getattr(func, 'id', '') == 'add_overrides' or (
                        getattr(func, 'attr', '') == 'update' and getattr(func.value, 'id', '') == 'ANSWER_OVERRIDES'):
                    value = node.value.args[0] if node.value.args else None
            if isinstance(value, ast.Dict):
                for key, line in const_keys(value):
                    if key in seen:
                        errors.append('%s:%d: ответ на вопрос %r задан повторно (первый — строка %d)' % (rel, line, key, seen[key]))
                    else:
                        seen[key] = line

if errors:
    print('\n'.join(errors))
    sys.exit(1)
print('Генераторы: синтаксис и ключи в порядке (%d файлов)' % len(list((ROOT / 'scripts').glob('*.py'))))
