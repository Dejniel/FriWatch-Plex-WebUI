import { Box } from "@mui/material";
import { useCallback, useRef, type ReactNode, type Key } from "react";
import {
  VIRTUAL_GRID_GAP,
  type useVirtualGrid,
} from "shared/lib/useVirtualGrid";
import { useDirectionalCollection } from "./useDirectionalCollection";

/** Render only the rows computed by useVirtualGrid; features supply their data. */
export default function VirtualGrid({
  grid,
  itemKey,
  renderItem,
  columnWeights,
}: {
  grid: ReturnType<typeof useVirtualGrid>;
  itemKey?: (index: number) => Key;
  columnWeights?: (start: number, columns: number) => readonly number[];
  renderItem: (index: number, imageSizes: string) => ReactNode;
}) {
  const {
    rows,
    columns,
    rowHeight,
    displayCount,
    cardWidth,
    itemWidth,
    top,
    ref: gridRef,
  } = grid;
  const root = useRef<HTMLDivElement>(null);
  const onKeyDown = useDirectionalCollection({
    root,
    count: displayCount,
    columns,
    identity: grid.navigationKey,
    reveal: grid.revealItem,
  });
  const setRoot = useCallback(
    (element: HTMLDivElement | null) => {
      root.current = element;
      gridRef(element);
    },
    [gridRef],
  );

  return (
    <Box
      ref={setRoot}
      tabIndex={-1}
      data-nav-collection={grid.navigationKey}
      onKeyDown={onKeyDown}
      sx={{
        width: "100%",
        height: grid.height,
        position: "relative",
      }}
    >
      {rows.map((row) => (
        <Box
          key={row.key}
          ref={grid.measureElement}
          data-index={row.index}
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: rowHeight,
            transform: `translateY(${row.start - top}px)`,
            display: "grid",
            gridTemplateColumns: columnWeights
              ? columnWeights(row.index * columns, columns)
                  .map((weight) => `minmax(0, ${weight}fr)`)
                  .join(" ")
              : `repeat(${columns}, minmax(0, 1fr))`,
            gap: `${VIRTUAL_GRID_GAP}px`,
            alignItems: "start",
          }}
        >
          {Array.from({ length: columns }, (_, column) => {
            const index = row.index * columns + column;
            return index >= displayCount ? (
              <Box key={column} />
            ) : (
              <Box
                key={itemKey?.(index) ?? index}
                data-nav-item=""
                data-nav-index={index}
                data-nav-key={String(itemKey?.(index) ?? index)}
                tabIndex={-1}
                sx={{
                  width:
                    grid.list || columnWeights
                      ? "100%"
                      : `min(100%, ${itemWidth}px)`,
                  justifySelf: "center",
                }}
              >
                {renderItem(index, `${Math.ceil(cardWidth)}px`)}
              </Box>
            );
          })}
        </Box>
      ))}
    </Box>
  );
}
