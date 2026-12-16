use alloc::vec::Vec;

use crate::proto::{
    BringInstanceToFront, Done, Event, InstanceTerminated, RejectReason, TerminateInstance, event,
    response,
};

use super::{Session, push};

impl Session {
    pub(super) fn bring_instance_to_front(
        &mut self,
        request: BringInstanceToFront,
        events: &mut Vec<Event>,
    ) -> Result<response::Body, RejectReason> {
        self.instance_index(request.instance_id)?;
        // インスタンスはすでに最前面にある.
        // そのウインドウ単体では最前面に来ないウインドウであっても, 現在の最前面のウインドウを維持する.
        if self
            .window(self.front_window_id)
            .is_some_and(|window| window.instance_id == request.instance_id)
        {
            return Ok(response::Body::Done(Done {}));
        }
        if let Some(window) = self.windows.iter().find(|window| {
            window.instance_id == request.instance_id
                && window.takes_front()
                && !self.is_blocked(window.id)
        }) {
            self.set_front(window.id, events);
        }
        Ok(response::Body::Done(Done {}))
    }

    pub(super) fn terminate_instance(
        &mut self,
        request: TerminateInstance,
        events: &mut Vec<Event>,
    ) -> Result<response::Body, RejectReason> {
        let index = self.instance_index(request.instance_id)?;
        let roots = self
            .windows
            .iter()
            .filter(|window| {
                window.instance_id == request.instance_id && window.attributes.parent_window_id == 0
            })
            .map(|window| window.id)
            .collect();
        self.close_window_trees(roots, events);
        self.instances.remove(index);
        push(
            events,
            event::Body::InstanceTerminated(InstanceTerminated {
                instance_id: request.instance_id,
            }),
        );
        Ok(response::Body::Done(Done {}))
    }

    pub(super) fn instance_index(&self, instance_id: u32) -> Result<usize, RejectReason> {
        self.instances
            .iter()
            .position(|instance| instance.id == instance_id)
            .ok_or(RejectReason::UnknownInstance)
    }
}
