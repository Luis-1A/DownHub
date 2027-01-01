import { Suspense } from 'react';
import { CenarioFesta } from './MesversarioFesta';
import { UrsoMascote } from './UrsoMascote';

export function PalcoUrso(props: any) {
  const { festaMesversario, handleUrsoClick, nomeUrso, teddy, humor, formato, historyOpen, periodo, MadrugadaScene, teddyWakeId, teddyAcordou, acordarTeddy, balaoFala, setBalaoFala, setHumor } = props;
  const NOME_URSO = nomeUrso;
  return (
<div className={`palco ${festaMesversario ? 'palco-festa' : ''}`}>
          {festaMesversario && <CenarioFesta />}
          <button
            type="button"
            onClick={handleUrsoClick}
            className="urso-botao"
            aria-label={`Falar com o ${NOME_URSO}`}
            title={`Toque no ${NOME_URSO} para fazer carinho!`}
          >
            {teddy === 'acordado' ? (
              <UrsoMascote humor={festaMesversario && humor === 'sono' ? 'normal' : humor} formato={formato} historyOpen={historyOpen} periodo={periodo} mesversario={festaMesversario} />
            ) : (
              <span className="teddy-palco">
                <Suspense fallback={<UrsoMascote humor="sono" formato="mp4" historyOpen={false} periodo="madrugada" />}>
                  <MadrugadaScene
                    mood="normal"
                    hasHeadphones={false}
                    hasGlasses={false}
                    speech={null}
                    soundEnabled={false}
                    wakeTriggerId={teddyWakeId}
                    sleepTriggerId={0}
                    onWakeComplete={teddyAcordou}
                    onWakeNow={acordarTeddy}
                    onSleepNow={() => {}}
                    onHeadClick={acordarTeddy}
                    onBellyClick={acordarTeddy}
                    showControls={false}
                  />
                </Suspense>
              </span>
            )}
          </button>

          {/* Speech bubble - dismissible on click */}
          <div
            className={`balao ${balaoFala ? 'on' : ''}`}
            onClick={() => {
              setBalaoFala(null);
              setHumor('normal');
            }}
            style={{
              cursor: balaoFala ? 'pointer' : 'default',
              pointerEvents: balaoFala ? 'auto' : 'none'
            }}
            title={balaoFala ? 'Toque para fechar a fala' : undefined}
            role="status"
            aria-live="polite"
          >
            {balaoFala}
          </div>
        </div>
  );
}
