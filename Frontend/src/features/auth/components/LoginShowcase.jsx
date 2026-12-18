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
          One workspace for your entire school.
        </p>
      </div>

      <div className="login-showcase-art">
        <svg
          className="login-showcase-strokes"
          viewBox="0 0 800 96"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <path
            fill="#1a394d"
            d="M 0 7 L 63 16 116 25 174 32 286 37 363 41
               493 45 432 46 575 50 515 51 402 55 311 55
               388 60 328 60 422 66 319 63 246 67 177 71
               231 76 160 76 106 82 0 96 Z"
          />
          <path
            fill="#77919b"
            opacity=".32"
            d="M 0 27 L 161 37 302 41 160 39 0 29 Z
               M 31 45 L 238 48 399 50 238 49 31 47 Z
               M 17 62 L 193 68 269 71 191 70 17 63 Z
               M 382 48 L 615 51 800 56 615 52 382 49 Z"
          />
        </svg>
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
