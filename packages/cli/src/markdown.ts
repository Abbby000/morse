export type MarkdownStream = {
  push(text: string): string;
  flush(): string;
};

export function createMarkdownStream(): MarkdownStream {
  return {
    push(text: string): string {
      return text;
    },
    flush(): string {
      return "";
    },
  };
}
