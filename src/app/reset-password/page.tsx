import { ResetPasswordForm } from "@/components/account/ResetPasswordForm";

export const metadata = { title: "Reset password" };

export default function Page() {
  return (
    <div className="wrap py-10">
      <ResetPasswordForm />
    </div>
  );
}
