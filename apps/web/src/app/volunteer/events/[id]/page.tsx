import type { Metadata } from 'next';
import { EventDetailClient } from './event-detail-client';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Event Details (${id.slice(0, 8)})`,
    description: 'View volunteer event schedule, venue, and application status on Volunteer Atlas.',
  };
}

export default async function VolunteerEventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <EventDetailClient eventId={id} />;
}
