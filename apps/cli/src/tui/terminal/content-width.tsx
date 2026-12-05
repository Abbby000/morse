import { useWindowSize } from "ink";
import { createContext, useContext } from "react";
import type { ReactNode } from "react";

const ContentWidthContext = createContext<number | null>(null);

/** Reserves the sidebar columns so descendants size themselves to the main pane. */
export function ContentWidthProvider({
  columns,
  children,
}: {
  columns: number;
  children: ReactNode;
}): ReactNode {
  return (
    <ContentWidthContext.Provider value={columns}>
      {children}
    </ContentWidthContext.Provider>
  );
}

/** Columns available to the main pane, excluding the left stick. */
export function useContentWidth(): number {
  const { columns } = useWindowSize();
  const contentColumns = useContext(ContentWidthContext);
  return contentColumns ?? columns;
}
