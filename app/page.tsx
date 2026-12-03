import Museum from "@/components/Museum";
import FlatGallery from "@/components/Placard";
import { ENTRANCE } from "@/lib/museum";

/** The entrance: visitors arrive in the first gallery */
export default function Home() {
  return (
    <>
      <Museum slug={ENTRANCE.slug} />
      <FlatGallery gallery={ENTRANCE} />
    </>
  );
}
