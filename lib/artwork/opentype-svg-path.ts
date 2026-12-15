import type { Path } from "opentype.js";

export function isCorruptSvgPathData(d: string | null | undefined): boolean {
  return !d || /NaN|Infinity/i.test(d);
}

function pathCommandsToSvgD(path: Path, decimals = 3): string | null {
  let d = "";
  for (const command of path.commands) {
    const values: number[] = [];
    for (const key of ["x1", "y1", "x2", "y2", "x", "y"] as const) {
      if (key in command) {
        const value = (command as unknown as Record<string, number>)[key];
        if (!Number.isFinite(value)) return null;
        values.push(Number(value.toFixed(decimals)));
      }
    }
    if (command.type === "Z") {
      d += "Z";
    } else {
      d += `${command.type}${values.join(" ")}`;
    }
  }
  return d || null;
}

export function opentypePathToSvgD(
  path: Path,
  decimals = 3
): string | null {
  const direct = path.toPathData(decimals);
  if (!isCorruptSvgPathData(direct)) return direct;
  return pathCommandsToSvgD(path, decimals);
}
