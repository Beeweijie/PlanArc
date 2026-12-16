export function linePath(points, key, x, y) {
  let next = "M";
  return points
    .map((p) => {
      if (p[key] == null) {
        next = "M";
        return "";
      }
      const command = next;
      next = "L";
      return command + x(p.date).toFixed(2) + "," + y(p[key]).toFixed(2);
    })
    .join(" ");
}
