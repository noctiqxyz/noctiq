import { Btn } from "@/components/site/Btn";

export default function NotFound() {
  return (
    <section className="phead" style={{ minHeight: "70vh" }}>
      <div className="wrap">
        <p className="label g m-0">404 · Nothing here</p>
        <h1 className="h1 mt-6">This page used up its budget.</h1>
        <div className="mt-10">
          <Btn href="/run">Run a task instead</Btn>
        </div>
      </div>
    </section>
  );
}
