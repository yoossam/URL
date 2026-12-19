import Link from "next/link";

export default function HomeLink() {
  return (
    <Link
      href="/"
      className="account-bar-action"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        justifySelf: "center",
        minHeight: 44,
        background: "var(--brand-strong)",
      }}
    >
      샘링크 홈으로
    </Link>
  );
}
