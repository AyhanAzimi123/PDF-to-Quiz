/**
 * Generates a real, valid, multi-page PDF 1.4 binary entirely client-side
 * (no external network requests, no fake PDF stubs). Useful for testing the
 * real PDF.js reader, text extractor, chapter detector, and page range selector.
 */
function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildPageStream(lines: { text: string; size: number; y: number }[]): string {
  const cmds: string[] = ['BT'];
  for (const line of lines) {
    cmds.push(`/F1 ${line.size} Tf`);
    cmds.push(`1 0 0 1 56 ${line.y} Tm`);
    cmds.push(`(${escapePdfText(line.text)}) Tj`);
  }
  cmds.push('ET');
  return cmds.join('\n');
}

export function createSampleStudyPdfFile(): File {
  const pagesContent: { text: string; size: number; y: number }[][] = [
    [
      { text: 'Chapter 1: Foundations of Cellular Energetics', size: 18, y: 740 },
      { text: 'Cellular energetics describes how living cells capture, transform, and spend free energy.', size: 11, y: 700 },
      { text: 'According to the First Law of Thermodynamics, energy cannot be created or destroyed,', size: 11, y: 680 },
      { text: 'only converted from one form to another. The Second Law states that entropy increases', size: 11, y: 662 },
      { text: 'in every spontaneous process within an isolated system.', size: 11, y: 644 },
      { text: 'Gibbs Free Energy Equation: delta G = delta H - T * delta S', size: 12, y: 608 },
      { text: 'When delta G is negative, a reaction is exergonic and releases usable free energy.', size: 11, y: 584 },
      { text: 'When delta G is positive, the reaction is endergonic and requires energy input.', size: 11, y: 566 },
      { text: 'ATP (adenosine triphosphate) is the universal energy currency of the cell.', size: 11, y: 534 },
      { text: 'Hydrolysis of ATP to ADP + Pi releases approximately -30.5 kJ/mol under standard', size: 11, y: 516 },
      { text: 'conditions (and roughly -50 kJ/mol inside typical living cells).', size: 11, y: 498 },
      { text: 'Cells couple exergonic ATP hydrolysis to endergonic work such as active transport,', size: 11, y: 472 },
      { text: 'mechanical contraction, and macromolecular biosynthesis.', size: 11, y: 454 },
    ],
    [
      { text: 'Chapter 2: Glycolysis and Substrate-Level Phosphorylation', size: 18, y: 740 },
      { text: 'Glycolysis takes place in the cytosol and does not require molecular oxygen (O2).', size: 11, y: 700 },
      { text: 'It converts one 6-carbon glucose molecule into two 3-carbon pyruvate molecules', size: 11, y: 682 },
      { text: 'across ten enzyme-catalyzed steps divided into two distinct phases:', size: 11, y: 664 },
      { text: '1. Energy Investment Phase: consumes 2 ATP molecules to phosphorylate intermediates.', size: 11, y: 634 },
      { text: '2. Energy Payoff Phase: produces 4 ATP and 2 NADH molecules.', size: 11, y: 614 },
      { text: 'Net yield per glucose: 2 Pyruvate, 2 net ATP, and 2 NADH.', size: 12, y: 582 },
      { text: 'Phosphofructokinase-1 (PFK-1) is the primary committed and rate-limiting enzyme.', size: 11, y: 550 },
      { text: 'High levels of ATP and citrate allosterically inhibit PFK-1 to slow glycolysis.', size: 11, y: 532 },
      { text: 'Conversely, AMP and fructose-2,6-bisphosphate potently activate PFK-1 when the cell', size: 11, y: 514 },
      { text: 'needs rapid ATP generation. Under anaerobic conditions, fermentation regenerates NAD+', size: 11, y: 496 },
      { text: 'from NADH so glycolysis can continue producing ATP.', size: 11, y: 478 },
    ],
    [
      { text: 'Chapter 3: The Citric Acid Cycle', size: 18, y: 740 },
      { text: 'In aerobic organisms, pyruvate enters the mitochondrial matrix where pyruvate', size: 11, y: 700 },
      { text: 'dehydrogenase converts it into acetyl-CoA, releasing one CO2 and generating one NADH.', size: 11, y: 682 },
      { text: 'The citric acid cycle (Krebs cycle) oxidizes the 2-carbon acetyl group completely to', size: 11, y: 656 },
      { text: 'two molecules of CO2 across eight enzymatic reactions.', size: 11, y: 638 },
      { text: 'Key products per turn of the cycle (one acetyl-CoA):', size: 12, y: 604 },
      { text: '- 3 NADH molecules', size: 11, y: 582 },
      { text: '- 1 FADH2 molecule', size: 11, y: 564 },
      { text: '- 1 GTP (energetically equivalent to 1 ATP)', size: 11, y: 546 },
      { text: '- 2 CO2 molecules released', size: 11, y: 528 },
      { text: 'Because one glucose yields two pyruvate molecules, the cycle turns twice per glucose.', size: 11, y: 496 },
      { text: 'The cycle is regulated mainly by substrate availability, product inhibition, and', size: 11, y: 478 },
      { text: 'the cellular ATP/ADP and NADH/NAD+ ratios.', size: 11, y: 460 },
    ],
    [
      { text: 'Chapter 4: Oxidative Phosphorylation and Chemiosmosis', size: 18, y: 740 },
      { text: 'Most ATP in aerobic respiration is generated in the inner mitochondrial membrane by', size: 11, y: 700 },
      { text: 'the electron transport chain (ETC) coupled with ATP synthase.', size: 11, y: 682 },
      { text: 'Complexes I, III, and IV use energy from high-energy electrons donated by NADH and', size: 11, y: 656 },
      { text: 'FADH2 to pump protons (H+) from the matrix into the intermembrane space.', size: 11, y: 638 },
      { text: 'Molecular oxygen (O2) serves as the final electron acceptor at Complex IV, forming H2O.', size: 11, y: 612 },
      { text: 'The resulting electrochemical proton gradient is called the proton-motive force.', size: 11, y: 586 },
      { text: 'Chemiosmosis: protons flow down their gradient through ATP synthase (F0F1 complex),', size: 11, y: 560 },
      { text: 'driving conformational changes that synthesize ATP from ADP + Pi.', size: 11, y: 542 },
      { text: 'Theoretical yield is roughly 30 to 32 ATP molecules per oxidized glucose molecule.', size: 12, y: 508 },
      { text: 'If oxygen is absent, electron flow halts and the proton gradient quickly collapses.', size: 11, y: 482 },
    ],
  ];

  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjNums: number[] = [];
  const nextObjStart = 4;

  for (let i = 0; i < pagesContent.length; i++) {
    pageObjNums.push(nextObjStart + i * 2);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);

  for (let i = 0; i < pagesContent.length; i++) {
    const pageNum = nextObjStart + i * 2;
    const contentNum = pageNum + 1;
    const stream = buildPageStream(pagesContent[i]);
    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info << /Title (Cellular Energetics Study Guide) /Author (PDF Quizzer Sample) >> >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new File([pdf], 'Cellular_Energetics_Study_Guide.pdf', {
    type: 'application/pdf',
  });
}
