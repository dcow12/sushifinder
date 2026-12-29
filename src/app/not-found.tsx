import Link from "next/link";
import { Nigiri } from "@/components/art/nigiri";

export default function NotFound() {
  return (
    <div className="wrap grid min-h-[70svh] items-center gap-10 py-16 md:grid-cols-2">
      <div>
        <h1 className="display text-page">Off the menu</h1>
        <p className="quiet mt-6">There is no page at this address.</p>
        {/* A plain form, so it works before any script has loaded. */}
        <form
          action="/search"
          role="search"
          className="mt-8 flex max-w-[30rem] rounded-lg bg-shari p-1.5 ring-1 ring-soy focus-within:ring-[3px] focus-within:ring-glaze"
        >
          <label htmlFor="lost-craving" className="sr-only">
            What are you craving?
          </label>
          <input
            id="lost-craving"
            name="q"
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={200}
            spellCheck={false}
            placeholder="What are you craving?"
            className="min-w-0 flex-1 bg-transparent px-3 text-lg outline-none placeholder:text-muted"
          />
          <button type="submit" className="btn px-5">
            Search
          </button>
        </form>
        <p className="mt-6 text-lg font-light">
          Or start from the{" "}
          <Link href="/" className="link font-medium">
            home page
          </Link>
          .
        </p>
      </div>
      <Nigiri neta="tamago" className="w-full" />
    </div>
  );
}
