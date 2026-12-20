import { Maki } from "./art/maki";

export function SectionLabel({ children, as: Tag = "p" }: { children: React.ReactNode; as?: "p" | "h2" }) {
  return (
    <Tag className="section-label">
      <Maki className="size-6" />
      {children}
    </Tag>
  );
}
