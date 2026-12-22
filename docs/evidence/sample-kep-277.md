# KEP-277: Ephemeral Containers (excerpt)

Excerpt from Kubernetes Enhancement Proposal KEP-277, Ephemeral Containers, by the Kubernetes Authors, Apache License 2.0.

Source: https://github.com/kubernetes/enhancements/blob/53669b7ae269894c2c878b3f93c2e7714c7098ae/keps/sig-node/277-ephemeral-containers/README.md (last commit to the file, 2022-06-21; read on Dec 9, 2026 from master at 880183cf97e9b175f6c22e454085a88c54959165).

Text is verbatim. Some paragraphs between the sections shown are left out.

## Proposal

In order to execute binaries that may not have been included at pod creation
type, we will introduce a new type of container, the Ephemeral Container, which
may be added to a pod that is already running. Ephemeral containers are not the
building blocks of services: they're an alternative to copying binaries to
pods or building large container images that may have every binary you might
need.

Because they don't fit within the normal pod lifecycle, and since they're not
intended for building services, ephemeral containers have a number of
restrictions:

* They may only be added a pod that has already been created.
* They will not be restarted.
* No resources are reserved for processes in ephemeral containers, and resource
  configuration may not be specified.
* Fields used for building services, such as ports, may not be specified.

### Creating Ephemeral Containers

Ephemeral containers are described in the `EphemeralContainers` field of
`Pod.Spec`. This must be updated using the `/ephemeralcontainers` subresource,
similarly to updating `Pod.Status` via `/status`.

There are no limits on the number of Ephemeral Containers that can be created in
a pod, but exceeding a pod's resource allocation may cause the pod to be
evicted.

### Configurable Security Policy

The ability to add containers to a pod implies security trade offs. We've
received the following requirements and feedback on the alpha implementation:

*   Admission controllers should be able to enforce policy based on the
    cumulative pod specification, so operations that prune information,
    such as removing Ephemeral Containers should not be allowed.
*   Restarting a pod is disruptive, so for reasons of operation, security,
    and resource hygiene it should be possible to delete Ephemeral Containers
    via the API. ([#84764]).
*   Ephemeral Containers could allow privilege escalation greater than that
    of the initial pod, so setting a custom security context should not be
    allowed.
*   Ephemeral Containers, which are initiated by humans for debugging purposes,
    should be allowed a more permissive security context regular containers.
    ([#53188])

Security policy is a problem better solved through the existing extension
mechanism for applying custom policy: [Admission Controllers].

Cluster administrators will be expected to choose from one of the following
mechanisms for restricting usage of ephemeral containers:

*   Use RBAC to control which users are allowed to access the
    `/ephemeralcontainers` subresource.
*   Write or use a third-party admission controller to allow or reject
    Pod updates that modify ephemeral containers based on the content of
    the update.
*   Disable the feature using the `EphemeralContainers` feature gate.

This means that all ephemeral container features will be allowed in a default
Kubernetes install.

[Admission Controllers]: https://kubernetes.io/docs/reference/access-authn-authz/extensible-admission-controllers/

#### Specifying Security Context

The initial implementation of Ephemeral Containers prohibited setting a
`securityContext` for an Ephemeral Container. This is now explicitly allowed.
Cluster administrators wishing to limit this feature should prevent this using
admission control or RBAC.

#### Compatibility with existing Admission Controllers

Existing Admission Controllers concerned with security will need to be updated
to examine the `securityContext` of `ephemeralContainers`. Admission Controllers
configured to fail open (for example, by ignoring updates using the
`/ephemeralcontainers` subresource or not checking ephemeral containers for
a security context) are at risk of no longer protecting against privilege
escalation.

Because the initial implementation of the Ephemeral Containers API specified
that `securityContext` in ephemeral containers is not allowed, some Admission
Controllers may have chosen to ignore this field.

Since it's not feasible to discover how many admission controllers are affected
by this, the best way to move forward is to make the change sooner rather than
later and emphasize the change in release notes. We'll stress that cluster
administrators should ensure that their admission controllers support ephemeral
containers prior to upgrading and provide instructions for how to disable
ephemeral container creation in a cluster.

### Risks and Mitigations

#### Security Considerations

Ephemeral Containers have no additional privileges above what is available to
any `v1.Container`. It's the equivalent of configuring an shell container in a
pod spec except that it is created on demand.

Admission plugins must be updated to guard `/ephemeralcontainers`. They should
apply the same container image and security policy as for regular containers.

We designed the API to be compatible with the existing Kubernetes RBAC
mechanism. Cluster Administrators are able to authorize Ephemeral Containers
independent of other pod operations.

We've worked with the sig-auth leads to review these changes.
