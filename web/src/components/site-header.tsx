import Link from "next/link";
import {TediLogo} from "@/components/tedi-logo";

const desktopNavItems = [
  {href: "/projects", label: "WORK"},
  {href: "/about", label: "ABOUT"},
  {href: "/journal", label: "JOURNAL"},
] as const;

const mobileNavItems = [
  {
    href: "/projects",
    label: "Work",
    icon: "/assets/nav/icon-work.svg",
    fontClass: "font-[family-name:var(--font-inter)] font-normal",
  },
  {
    href: "/about",
    label: "About",
    icon: "/assets/nav/icon-about.svg",
    fontClass: "font-[family-name:var(--font-fira-sans)] font-normal",
  },
  {
    href: "/journal",
    label: "Journal",
    icon: "/assets/nav/icon-archive.svg",
    fontClass: "font-[family-name:var(--font-fira-sans)] font-normal",
  },
] as const;

export function SiteHeader() {
  return (
    <>
      <header className="hidden h-[82px] w-full items-center justify-between bg-white px-4 md:flex dark:bg-black">
        <Link href="/" aria-label="TEDI Studio home" className="relative shrink-0">
          <TediLogo />
        </Link>
        <nav className="flex flex-col items-start rounded-[18px]">
          <div className="flex items-center">
            {desktopNavItems.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="flex items-center justify-center px-4 py-[15px] font-[family-name:var(--font-inter)] text-[16px] font-semibold leading-[100%] text-black transition-colors duration-150 ease-out hover:text-black/50 dark:text-white dark:hover:text-white/50"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      </header>

      <header className="flex h-[74px] w-full items-center justify-between rounded-[12px] bg-white px-4 md:hidden dark:bg-black">
        <Link href="/" aria-label="TEDI Studio home" className="relative shrink-0">
          <img
            alt=""
            src="/assets/nav/tedi-studio-submark.png"
            width={70}
            height={36}
            className="block h-9 w-auto max-w-none dark:invert"
          />
        </Link>
        <nav className="flex w-[180px] items-center justify-between">
          {mobileNavItems.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="flex w-[60px] flex-col items-center justify-center gap-[5px] px-3 py-[15px] text-black dark:text-white"
            >
              <img
                alt=""
                src={item.icon}
                width={24}
                height={24}
                className="block max-w-none dark:invert"
              />
              <span className={`${item.fontClass} text-[12px] leading-[normal] whitespace-nowrap`}>
                {item.label}
              </span>
            </Link>
          ))}
        </nav>
      </header>
    </>
  );
}
