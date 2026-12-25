import { Link } from 'react-router-dom';
import { KenyaFlagIcon } from '../common/KenyaFlagIcon';

export function Footer() {
  return (
    <footer className="hidden lg:block bg-white dark:bg-[#000000] text-slate-600 dark:text-[#B3B3B3] border-t border-slate-200 dark:border-white/10 mt-[10px]">
      <div className="max-w-[1280px] mx-auto w-full px-[7px] py-4 flex items-center justify-between gap-3 text-[12px]">
        <div className="inline-flex items-center gap-1.5">
          <span className="font-display font-extrabold text-[16px] text-slate-900 dark:text-white leading-none">
            adBay
          </span>
          <KenyaFlagIcon className="w-[15px] h-[15px] shrink-0" />
          <span className="text-slate-500 dark:text-[#A3A3A3] ml-1">© 2026</span>
        </div>

        <div className="flex items-center gap-4">
          <Link
            to="/sell"
            className="font-semibold text-[#15803D] dark:text-[#4ADE80] hover:underline transition-colors"
          >
            Sell on adBay
          </Link>
          <Link
            to="/page/terms-and-conditions"
            className="font-medium hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors"
          >
            Terms &amp; Conditions
          </Link>
          <Link
            to="/page/privacy-policy"
            className="font-medium hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors"
          >
            Privacy Policy
          </Link>
        </div>
      </div>
    </footer>
  );
}
