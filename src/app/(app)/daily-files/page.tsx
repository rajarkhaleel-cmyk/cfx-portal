import { Suspense } from "react";
import DailyFilesPage from "@/components/portal/DailyFilesPage";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <DailyFilesPage />
    </Suspense>
  );
}
