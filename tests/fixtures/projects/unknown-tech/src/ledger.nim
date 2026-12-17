proc total(items: seq[int]): int =
  for i in items:
    result += i

echo total(@[1, 2, 3])
