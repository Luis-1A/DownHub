export function AssistirArea(props:any){const {assistindo,ModoAssistir,ehFavorito,alternarFavorito,setAssistindo,removerDoHistorico}=props.deps; return (<>
      {assistindo && assistindo.itens.length > 0 && (
        <ModoAssistir
          itens={assistindo.itens}
          indiceInicial={assistindo.indice}
          ehFavorito={ehFavorito}
          alternarFavorito={alternarFavorito}
          fechar={() => setAssistindo(null)} remover={(item) => removerDoHistorico(item as any)}
        />
      )}
</>);}
