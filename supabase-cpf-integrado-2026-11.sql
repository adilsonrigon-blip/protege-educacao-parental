-- PROTEGE: executar no SQL Editor, em janela de manutenção, após backup.
-- Não apagar dados; resolver os resultados das consultas de diagnóstico antes de ativar índices.
ALTER TABLE public.familias_interessadas ADD COLUMN IF NOT EXISTS cpf_responsavel1 text;
ALTER TABLE public.familias_interessadas ADD COLUMN IF NOT EXISTS cpf_responsavel2 text;
ALTER TABLE public.familias ADD COLUMN IF NOT EXISTS cpf_responsavel1 text;
ALTER TABLE public.familias ADD COLUMN IF NOT EXISTS cpf_responsavel2 text;
-- DIAGNÓSTICO: revisar manualmente CPFs em branco, inválidos ou repetidos.
SELECT 'interessadas' AS origem,id,cpf_responsavel1,cpf_responsavel2 FROM public.familias_interessadas WHERE cpf_responsavel1 IS NULL OR cpf_responsavel1 !~ '^[0-9]{11}$';
SELECT 'familias' AS origem,id,cpf_responsavel1,cpf_responsavel2 FROM public.familias WHERE cpf_responsavel1 IS NULL OR cpf_responsavel1 !~ '^[0-9]{11}$';
-- Backfill somente quando a família tem origem identificada; não sobrescrever dados existentes.
UPDATE public.familias f SET cpf_responsavel1=COALESCE(f.cpf_responsavel1,i.cpf_responsavel1),cpf_responsavel2=COALESCE(f.cpf_responsavel2,i.cpf_responsavel2)
FROM public.familias_interessadas i WHERE f.origem_interesse_id=i.id AND (f.cpf_responsavel1 IS NULL OR f.cpf_responsavel2 IS NULL);
-- Restrição de duplicidade em cada tabela (inclui CPF secundário e cruzamento de papéis).
CREATE OR REPLACE FUNCTION public.protege_cpf_unico() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE other_id uuid;
BEGIN
 NEW.cpf_responsavel1:=NULLIF(regexp_replace(COALESCE(NEW.cpf_responsavel1,''),'[^0-9]','','g'),'');
 NEW.cpf_responsavel2:=NULLIF(regexp_replace(COALESCE(NEW.cpf_responsavel2,''),'[^0-9]','','g'),'');
 IF NEW.cpf_responsavel1 IS NULL OR length(NEW.cpf_responsavel1)<>11 THEN RAISE EXCEPTION 'CPF principal obrigatório (11 dígitos)' USING ERRCODE='23514'; END IF;
 IF NEW.cpf_responsavel2 IS NOT NULL AND (length(NEW.cpf_responsavel2)<>11 OR NEW.cpf_responsavel2=NEW.cpf_responsavel1) THEN RAISE EXCEPTION 'CPF secundário inválido ou igual ao principal' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='familias' THEN
   SELECT i.id INTO other_id FROM public.familias_interessadas i
   WHERE (i.cpf_responsavel1 IN (NEW.cpf_responsavel1,NEW.cpf_responsavel2) OR i.cpf_responsavel2 IN (NEW.cpf_responsavel1,NEW.cpf_responsavel2)) AND i.id IS DISTINCT FROM NEW.origem_interesse_id LIMIT 1;
 ELSE
   SELECT f.id INTO other_id FROM public.familias f
   WHERE (f.cpf_responsavel1 IN (NEW.cpf_responsavel1,NEW.cpf_responsavel2) OR f.cpf_responsavel2 IN (NEW.cpf_responsavel1,NEW.cpf_responsavel2)) AND f.origem_interesse_id IS DISTINCT FROM NEW.id LIMIT 1;
 END IF;
 IF other_id IS NOT NULL THEN RAISE EXCEPTION 'CPF já vinculado a outra família' USING ERRCODE='23505'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protege_cpf_interessadas ON public.familias_interessadas;
CREATE TRIGGER protege_cpf_interessadas BEFORE INSERT OR UPDATE OF cpf_responsavel1,cpf_responsavel2 ON public.familias_interessadas FOR EACH ROW EXECUTE FUNCTION public.protege_cpf_unico();
DROP TRIGGER IF EXISTS protege_cpf_familias ON public.familias;
CREATE TRIGGER protege_cpf_familias BEFORE INSERT OR UPDATE OF cpf_responsavel1,cpf_responsavel2 ON public.familias FOR EACH ROW EXECUTE FUNCTION public.protege_cpf_unico();
-- Após a conversão feita pela RPC existente, transferir os CPFs para a família definitiva.
CREATE OR REPLACE FUNCTION public.protege_cpf_apos_conversao() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.origem_interesse_id IS NOT NULL THEN
  UPDATE public.familias f SET cpf_responsavel1=i.cpf_responsavel1,cpf_responsavel2=i.cpf_responsavel2
  FROM public.familias_interessadas i WHERE f.id=NEW.id AND i.id=NEW.origem_interesse_id;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protege_cpf_conversao ON public.familias;
CREATE TRIGGER protege_cpf_conversao AFTER INSERT ON public.familias FOR EACH ROW EXECUTE FUNCTION public.protege_cpf_apos_conversao();
-- ÍNDICES: executar SOMENTE após verificar e sanear duplicidades existentes.
-- Não habilitados automaticamente: requerem diagnóstico de colisões entre responsáveis.
-- Também é recomendada uma tabela central de CPF por família para unicidade transacional global.
