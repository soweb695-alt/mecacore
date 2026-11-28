/** Colonne « Réf. » en lecture : référence de la pièce, puis pièces comprises (référence × quantité totale). */
export function RefsLecture({ reference, pieces = [], quantiteLigne = 1 }: { reference?: string | null; pieces?: { reference: string; nom: string; quantite: number }[]; quantiteLigne?: number }) {
  if (!reference && pieces.length === 0) return <span className="text-muted-foreground">–</span>;
  return (
    <div className="space-y-0.5 text-xs">
      {reference && <span className="inline-block whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 font-mono text-primary">{reference}</span>}
      {pieces.map((p, i) => (
        <div key={i} title={p.nom}>
          <span className="inline-block whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 font-mono text-primary">{p.reference}</span> <span className="text-muted-foreground">×{p.quantite * quantiteLigne}</span>
        </div>
      ))}
    </div>
  );
}
