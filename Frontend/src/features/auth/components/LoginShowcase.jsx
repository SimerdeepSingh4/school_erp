import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";

const courtyardImage = `${import.meta.env.BASE_URL}Sunlit%20school%20courtyard.webp`;

export function LoginShowcase() {
  return (
    <div className="login-showcase hidden md:flex">
      <div className="login-showcase-copy">
        <SchoolBrandMark
          className="login-brand"
          markClassName="login-brand-mark"
        />

        <p className="login-showcase-title">
          School management <em>portal</em>
        </p>
        <p className="login-showcase-audience">
          For school staff, teachers and families.
        </p>
      </div>

      <div className="login-showcase-art">
        <img
          src={courtyardImage}
          alt=""
          width={1722}
          height={913}
          loading="lazy"
          fetchPriority="high"
          draggable={false}
        />
      </div>
    </div>
  );
}
