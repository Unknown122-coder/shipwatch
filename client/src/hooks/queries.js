import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/endpoints.js';

/**
 * Query keys in one place.
 *
 * Every mutation has to invalidate the right caches - creating a deployment
 * changes the deployment list AND every metric - and that is only reliable if
 * the keys are not spelled out by hand at each call site.
 */
export const keys = {
  services: (params) => ['services', params ?? {}],
  service: (id) => ['service', id],
  deployments: (params) => ['deployments', params ?? {}],
  incidents: (params) => ['incidents', params ?? {}],
  dora: (params) => ['metrics', 'dora', params ?? {}],
  serviceMetrics: (params) => ['metrics', 'services', params ?? {}],
};

/** Anything that can change a metric invalidates all of these. */
function invalidateAll(queryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['services'] }),
    queryClient.invalidateQueries({ queryKey: ['service'] }),
    queryClient.invalidateQueries({ queryKey: ['deployments'] }),
    queryClient.invalidateQueries({ queryKey: ['incidents'] }),
    queryClient.invalidateQueries({ queryKey: ['metrics'] }),
  ]);
}

export function useServices(params) {
  return useQuery({
    queryKey: keys.services(params),
    queryFn: () => api.services.list(params),
  });
}

/**
 * @param {Record<string, unknown>} [params]
 * @param {{ enabled?: boolean }} [options] Used by forms that must not fetch
 *   until a service has been chosen.
 */
export function useDeployments(params, options = {}) {
  return useQuery({
    queryKey: keys.deployments(params),
    queryFn: () => api.deployments.list(params),
    ...options,
  });
}

export function useIncidents(params) {
  return useQuery({
    queryKey: keys.incidents(params),
    queryFn: () => api.incidents.list(params),
  });
}

export function useDoraMetrics(params) {
  return useQuery({
    queryKey: keys.dora(params),
    queryFn: () => api.metrics.dora(params),
  });
}

export function useServiceMetrics(params) {
  return useQuery({
    queryKey: keys.serviceMetrics(params),
    queryFn: () => api.metrics.services(params),
  });
}

/**
 * Builds a mutation hook for one resource.
 *
 * The three resources differ only in which API functions they call, so the
 * cache-invalidation behaviour is written once.
 *
 * @param {(body: unknown) => Promise<unknown>} mutationFn
 */
function useInvalidatingMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => invalidateAll(queryClient),
  });
}

export const useCreateService = () => useInvalidatingMutation((body) => api.services.create(body));
export const useUpdateService = () =>
  useInvalidatingMutation(({ id, ...body }) => api.services.update(id, body));
export const useDeleteService = () =>
  useInvalidatingMutation(({ id, force }) => api.services.remove(id, { force }));

export const useCreateDeployment = () =>
  useInvalidatingMutation((body) => api.deployments.create(body));
export const useUpdateDeployment = () =>
  useInvalidatingMutation(({ id, ...body }) => api.deployments.update(id, body));
export const useDeleteDeployment = () =>
  useInvalidatingMutation(({ id }) => api.deployments.remove(id));

export const useCreateIncident = () =>
  useInvalidatingMutation((body) => api.incidents.create(body));
export const useUpdateIncident = () =>
  useInvalidatingMutation(({ id, ...body }) => api.incidents.update(id, body));
export const useDeleteIncident = () =>
  useInvalidatingMutation(({ id }) => api.incidents.remove(id));
