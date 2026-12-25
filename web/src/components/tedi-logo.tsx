export function TediLogo() {
  return (
    <span className="relative block h-[24.321px] w-[136.252px] dark:invert">
      <span className="absolute inset-[0_46.41%_0_0]">
        <span className="absolute inset-[-6.17%_-2.05%]">
          <img
            alt=""
            src="/assets/nav/logo-left.svg"
            width={76.0208}
            height={27.3201}
            className="block max-w-none"
          />
        </span>
      </span>
      <span className="absolute inset-[0_0_0_46.41%] flex items-center justify-center">
        <span className="h-full w-full rotate-180">
          <span className="relative block size-full">
            <span className="absolute inset-[-6.17%_-2.05%]">
              <img
                alt=""
                src="/assets/nav/logo-right.svg"
                width={76.0208}
                height={27.3201}
                className="block max-w-none"
              />
            </span>
          </span>
        </span>
      </span>
      <span className="absolute inset-[18.43%_7.4%_18.42%_7.44%]">
        <img
          alt=""
          src="/assets/nav/logo-wordmark.svg"
          width={116.037}
          height={15.3597}
          className="block max-w-none"
        />
      </span>
    </span>
  );
}
