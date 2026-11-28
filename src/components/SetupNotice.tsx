import BrandMark from "./BrandMark";

export default function SetupNotice({ message }: { message: string }) {
  return (
    <main className="screen center">
      <div className="notice">
        <BrandMark height="4rem" />
        <h1 className="hero-title">
          ડિજિટલ પુસ્તકાલય
        </h1>
        <p className="lead">{message}</p>
      </div>
    </main>
  );
}
