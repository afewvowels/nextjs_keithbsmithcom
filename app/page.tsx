import Museum from "@/components/Museum";
import FlatGallery from "@/components/Placard";
import Theatre from "@/components/Theatre";
import PhoneNote from "@/components/PhoneNote";
import PersonJsonLd from "@/components/PersonJsonLd";
import { ENTRANCE } from "@/lib/museum";

/** The entrance: visitors arrive in the first gallery */
export default function Home() {
  return (
    <>
      <Museum slug={ENTRANCE.slug} />
      <FlatGallery gallery={ENTRANCE} />
      <Theatre />
      <PhoneNote />
      <PersonJsonLd />
    </>
  );
}
