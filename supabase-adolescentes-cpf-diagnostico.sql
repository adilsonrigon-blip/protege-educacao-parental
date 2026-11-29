-- PROTEGE / adolescentes: revisão manual antes de aplicar em produção.
-- O cadastro definitivo já possui índice único no script V13.17.0.
-- Diagnóstico de CPFs repetidos em cada tabela (normalizados):
SELECT 'interessados' origem, regexp_replace(cpf,'[^0-9]','','g') cpf_normalizado, count(*) quantidade
FROM public.adolescentes_interessados GROUP BY 2 HAVING count(*)>1;
SELECT 'definitivos' origem, regexp_replace(cpf,'[^0-9]','','g') cpf_normalizado, count(*) quantidade
FROM public.cadastros_adolescentes GROUP BY 2 HAVING count(*)>1;
-- Revisar CPFs presentes em ambos os fluxos; a conversão legítima pode repetir o mesmo CPF.
SELECT i.id interesse_id, a.id cadastro_id, regexp_replace(i.cpf,'[^0-9]','','g') cpf
FROM public.adolescentes_interessados i JOIN public.cadastros_adolescentes a
ON regexp_replace(i.cpf,'[^0-9]','','g')=regexp_replace(a.cpf,'[^0-9]','','g');
-- Execute o índice abaixo SOMENTE após resolver os resultados de duplicidade acima.
-- Impede concorrência e diferenças de pontuação dentro da tabela de interessados.
-- CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS adolescentes_interessados_cpf_normalizado_uidx
-- ON public.adolescentes_interessados ((regexp_replace(cpf,'[^0-9]','','g')))
-- WHERE cpf IS NOT NULL AND regexp_replace(cpf,'[^0-9]','','g')<>'';
-- Atenção: unicidade ENTRE tabelas depende de desenho de conversão/RPC e não é garantida por índices separados.
