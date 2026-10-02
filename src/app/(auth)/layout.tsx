export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 px-4 py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Daybook</h1>
        <p className="text-muted">Habits, meal prep and plans, for you and your people.</p>
      </div>
      {children}
    </main>
  );
}
