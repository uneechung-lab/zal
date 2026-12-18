export default function SpacedText({ children }) {
  if (typeof children !== "string") return children;
  const parts = children.split(/( · |·|:)/g);
  return parts.map((part, i) => {
    if (part === " · ") {
      return (
        <span
          key={i}
          style={{
            display: "inline-block",
            paddingLeft: "0.34em",
            paddingRight: "0.3em",
            letterSpacing: 0
          }}
        >
          ·
        </span>
      );
    }
    if (part === "·" || part === ":") {
      return (
        <span
          key={i}
          style={{
            display: "inline-block",
            paddingLeft: "0.2em",
            paddingRight: "0.16em",
            letterSpacing: 0
          }}
        >
          {part}
        </span>
      );
    }
    return part;
  });
}
