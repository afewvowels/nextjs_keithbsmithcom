import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Archive from "@/components/Archive";
import ArchiveFlat from "@/components/ArchiveFlat";
import Theatre from "@/components/Theatre";
import PhoneNote from "@/components/PhoneNote";
import { GALLERIES, getGallery } from "@/lib/museum";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return GALLERIES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const g = getGallery(slug);
  if (!g) return {};
  return {
    title: `Gallery ${g.number}: ${g.name}, the Archive`,
    description: `The storeroom behind Gallery ${g.number}: ${g.summary}`,
  };
}

export default async function ArchivePage({ params }: Props) {
  const { slug } = await params;
  const gallery = getGallery(slug);
  if (!gallery) notFound();

  return (
    <>
      {/* one main landmark around both views (room on desktop, list on phones); only one shows at a time */}
      <main>
        <Archive slug={gallery.slug} />
        <ArchiveFlat gallery={gallery} />
      </main>
      <Theatre />
      <PhoneNote />
    </>
  );
}
