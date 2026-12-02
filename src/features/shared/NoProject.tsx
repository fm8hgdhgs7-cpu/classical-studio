import { useApp } from '@/store/appStore';
import { Button } from '@/ui/controls';
import { IconFolder } from '@/ui/Icons';

export function NoProject({ studio }: { studio: string }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="glass anim-sheet max-w-md rounded-[30px] px-8 py-10 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-fill text-accent"><IconFolder size={30} /></div>
        <h2 className="text-[22px] font-bold tracking-tight">{studio}</h2>
        <p className="mt-2 text-[15px] text-fg2">Apri o crea un progetto per iniziare a lavorare.</p>
        <Button variant="primary" className="mt-6" onClick={() => useApp.getState().setSection('projects')}>Vai ai progetti</Button>
      </div>
    </div>
  );
}
