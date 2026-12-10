"use client";

export type ImageUploadSpec = {
  label: string;
  value: string;
};

type ImageUploadGuidelinesProps = {
  title?: string;
  specs: ImageUploadSpec[];
  tips?: string[];
};

export function ImageUploadGuidelines({
  title = "Photo requirements & guidelines",
  specs,
  tips = [],
}: ImageUploadGuidelinesProps) {
  return (
    <div className="mt-4 rounded-2xl border border-[#C4EBF2] bg-[#F8FCFD] p-4">
      <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3D]">
        {title}
      </p>

      <dl className="mt-2.5 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
        {specs.map((spec) => (
          <div key={spec.label} className="space-y-0.5">
            <dt className="font-bold text-[#0B1F3D]">{spec.label}</dt>
            <dd className="leading-relaxed text-[#557393]">{spec.value}</dd>
          </div>
        ))}
      </dl>

      {tips.length > 0 ? (
        <ul className="mt-3 space-y-1 border-t border-[#C4EBF2]/80 pt-2.5 text-xs leading-relaxed text-[#557393]">
          {tips.map((tip) => (
            <li key={tip} className="flex gap-2">
              <span className="font-bold text-[#38B2D1]" aria-hidden>
                •
              </span>
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
