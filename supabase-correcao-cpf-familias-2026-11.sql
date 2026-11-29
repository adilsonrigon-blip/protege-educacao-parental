-- Execute no Supabase SQL Editor após verificar duplicidades existentes.
-- Não remove registros e não preenche CPFs desconhecidos.
ALTER TABLE public.familias_interessadas ADD COLUMN IF NOT EXISTS cpf_responsavel1 text;
ALTER TABLE public.familias_interessadas ADD COLUMN IF NOT EXISTS cpf_responsavel2 text;
-- Normaliza apenas os CPFs já armazenados.
UPDATE public.familias_interessadas SET cpf_responsavel1 = NULLIF(regexp_replace(cpf_responsavel1,'[^0-9]','','g'),'') WHERE cpf_responsavel1 IS NOT NULL;
UPDATE public.familias_interessadas SET cpf_responsavel2 = NULLIF(regexp_replace(cpf_responsavel2,'[^0-9]','','g'),'') WHERE cpf_responsavel2 IS NOT NULL;
-- Verifique se esta consulta retorna linhas ANTES de criar o índice.
SELECT cpf_responsavel1, count(*) FROM public.familias_interessadas WHERE cpf_responsavel1 IS NOT NULL GROUP BY cpf_responsavel1 HAVING count(*)>1;
CREATE UNIQUE INDEX IF NOT EXISTS familias_interessadas_cpf_responsavel1_unique ON public.familias_interessadas(cpf_responsavel1) WHERE cpf_responsavel1 IS NOT NULL;
-- Após saneamento dos registros antigos, avaliar NOT NULL e propagação à tabela definitiva.
