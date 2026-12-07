import Image from "next/image";

export function BrandLogo() {
  return <Image className="brand-logo" src="/brand/tripwire-logo.svg" alt="Tripwire" width={167} height={40} loading="eager" unoptimized />;
}
