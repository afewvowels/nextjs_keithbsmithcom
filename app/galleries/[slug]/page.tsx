import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Museum from "@/components/Museum";
import FlatGallery from "@/components/Placard";
import Theatre from "@/components/Theatre";
import PhoneNote from "@/components/PhoneNote";
import { ENTRANCE, GALLERIES, getGallery } from "@/lib/museum";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return GALLERIES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const g = getGallery(slug);
  if (!g) return {};
  return {
    title: `Gallery ${g.number}: ${g.name}`,
    description: g.summary,
    alternates: g === ENTRANCE ? { canonical: "/" } : undefined,
  };
}

export default async function GalleryPage({ params }: Props) {
  const { slug } = await params;
  const gallery = getGallery(slug);
  if (!gallery) notFound();

  return (
    <>
      {/* one main landmark around both views (room on desktop, list on phones); only one shows at a time */}
      <main>
        <Museum slug={gallery.slug} />
        <FlatGallery gallery={gallery} />
      </main>
      <Theatre />
      <PhoneNote />
    </>
  );
}
