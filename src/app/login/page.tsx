import { PortalLogin } from '@/components/PortalLogin';

export default function ShopLoginPage() {
  return <PortalLogin portal="shop" seasonalSnow={process.env.PRINTLY_SEASONAL_SNOW === '1'} />;
}
