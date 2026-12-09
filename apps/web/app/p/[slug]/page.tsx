import { notFound } from 'next/navigation';
import PublicProductPage from '@/components/public-product-page';
import { isPublicProductPageData } from '@/lib/commerce-intelligence/public-product';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function PublicCommerceProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) notFound();

  const { data, error } = await supabase.rpc('get_public_commerce_product_page', {
    p_slug: slug,
  });
  if (error) throw new Error('Public commerce product page could not be loaded.');
  if (!isPublicProductPageData(data)) notFound();

  return <PublicProductPage product={data} />;
}
